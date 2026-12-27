import { audioInputs, findInput, type AudioInput } from './audioInput';

/**
 * Speech recognition on the device itself (Vosk, in WebAssembly): free, works offline, and the audio
 * never leaves the phone. The worker comes from the vosk-browser package (see vite.config.ts); the
 * Spanish model is downloaded once and the worker keeps it in IndexedDB.
 */
const WORKER_URL = '/__voz/worker.js';
/** Not in Firebase Hosting: when its free monthly transfer runs out, the whole app stops. */
const MODEL_URL = 'https://ipc-alabanza-voz.netlify.app/modelo-es.tar.gz';
/** For when the server doesn't say it. */
const MODEL_BYTES = 39_817_729;
/** Without a single byte for this long, the connection is lost. */
const STALLED_MS = 30_000;
const SAMPLE_RATE = 16000;
const CHUNK = 4096;
/** Chunks waiting (a quarter of a second each) before dropping audio: late words are useless. */
const MAX_WAITING = 6;

export type VoiceError = 'permission' | 'microphone' | 'download' | 'unsupported';

export interface VoiceListener {
  /** Changes the song without asking for the microphone again. */
  setPhrases: (phrases: string[]) => void;
  /** Listens through another input, or through the one the device prefers. */
  setInput: (input: AudioInput | null) => void;
  /** The loudest sample of the last moment, from 0 to 1. */
  peak: () => number;
  stop: () => void;
}

interface WorkerMessage {
  event: 'download' | 'load' | 'result' | 'partialresult' | 'error';
  loaded?: number;
  total?: number;
  recognizerId?: string;
  result?: boolean | { text?: string; partial?: string };
  error?: string;
}

interface VoiceOptions {
  phrases: string[];
  input: AudioInput | null;
  /** What can be chosen now, and which one was asked for and is in use (null: the automatic one). */
  onInputs: (inputs: AudioInput[], inUse: AudioInput | null) => void;
  onHeard: (text: string, isFinal: boolean) => void;
  /** From 0 to 100, only while the model downloads. */
  onDownload?: (percent: number) => void;
  /** The device is too slow to keep up. */
  onSlow?: () => void;
  onEnded: () => void;
  signal: AbortSignal;
}

const fail = (error: VoiceError) => new Error(error);

export function isVoiceSupported(): boolean {
  // Without https there is no `mediaDevices`
  return 'mediaDevices' in navigator && 'AudioContext' in window && 'WebAssembly' in window;
}

async function openMicrophone(id?: string): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        // These are made for calls, and take the singing for noise
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: true,
        ...(id && { deviceId: { exact: id } }),
      },
    });
  } catch (err) {
    throw fail((err as DOMException)?.name === 'NotAllowedError' ? 'permission' : 'microphone');
  }
}

async function listInputs(): Promise<AudioInput[]> {
  try {
    return audioInputs(await navigator.mediaDevices.enumerateDevices());
  } catch {
    return [];
  }
}

/** Whether this device already has the model; the browser may delete it if it runs out of space. */
export function isVoiceDownloaded(): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      // Where the worker keeps its files, and the one it writes when everything is in place
      const open = indexedDB.open('/vosk');
      const ready = `/vosk/${MODEL_URL.replace(/\W/g, '_')}/extracted.ok`;
      open.onupgradeneeded = () => open.transaction?.abort(); // There was none: don't create it
      open.onerror = () => resolve(false);
      open.onsuccess = () => {
        const db = open.result;
        try {
          const count = db.transaction('FILE_DATA').objectStore('FILE_DATA').count(ready);
          count.onsuccess = () => resolve(count.result > 0);
          count.onerror = () => resolve(false);
        } catch {
          resolve(false);
        }
        db.close(); // It waits for the count
      };
    } catch {
      resolve(false);
    }
  });
}

function loadModel(worker: Worker, onDownload?: (percent: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    let stalled: number | undefined;
    const finish = (settle: () => void) => {
      window.clearTimeout(stalled);
      worker.removeEventListener('message', onMessage);
      settle();
    };
    const onMessage = ({ data }: MessageEvent<WorkerMessage>) => {
      if (data?.event === 'download') {
        const total = data.total || MODEL_BYTES;
        const loaded = Math.min(data.loaded ?? 0, total);
        window.clearTimeout(stalled);
        if (loaded < total) {
          stalled = window.setTimeout(() => finish(() => reject(fail('download'))), STALLED_MS);
        }
        onDownload?.(Math.floor((loaded / total) * 100));
      } else if (data?.event === 'load' && data.result) finish(resolve);
      else if (data?.event === 'load' || data?.event === 'error') {
        finish(() => reject(fail('download')));
      }
    };
    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', () => finish(() => reject(fail('download'))), { once: true });
    worker.postMessage({ action: 'load', modelUrl: MODEL_URL });
  });
}

export async function startVoice(options: VoiceOptions): Promise<VoiceListener> {
  if (!isVoiceSupported()) throw fail('unsupported');
  // Safari only starts audio that is created while the person touches the button
  const context = new AudioContext({ sampleRate: SAMPLE_RATE });
  let stream: MediaStream | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let wanted = options.input;
  let known = '';
  let worker: Worker | null = null;
  let stopped = false;

  const meter = context.createAnalyser();
  meter.fftSize = 2048;
  const samples = new Float32Array(meter.fftSize);
  let changing: number | undefined;
  let opening: Promise<void> = Promise.resolve();

  /** Opens the chosen input if it is connected, or else the one the device prefers. */
  const open = async () => {
    // Android changes the input of the whole device, and only with no other stream open
    stream?.getTracks().forEach((track) => track.stop());
    source?.disconnect();
    // Names, and in Safari also ids, are only true with the microphone already allowed and open
    let id = source ? findInput(await listInputs(), wanted)?.id : wanted?.id;
    let next: MediaStream;
    try {
      next = await openMicrophone(id);
    } catch (err) {
      if (!id) throw err;
      id = undefined;
      next = await openMicrophone();
    }
    const inputs = await listInputs();
    let chosen = findInput(inputs, wanted);
    if (chosen && chosen.id !== id && !stopped) {
      next.getTracks().forEach((track) => track.stop());
      try {
        next = await openMicrophone(chosen.id);
      } catch {
        chosen = null;
        next = await openMicrophone();
      }
    }
    if (stopped) {
      next.getTracks().forEach((track) => track.stop());
      return;
    }
    stream = next;
    source = context.createMediaStreamSource(next);
    source.connect(meter);
    if (context.state !== 'running') void context.resume();
    known = inputs.map((input) => input.id).join();
    // Also when it is unplugged
    next.getAudioTracks()[0]?.addEventListener('ended', () => {
      if (stream === next) changeSoon(true);
    });
    options.onInputs(inputs, chosen);
  };

  /** One at a time: plugging something in gives several notices together. */
  const reopen = () => {
    opening = opening.then(async () => {
      if (stopped) return;
      try {
        await open();
      } catch {
        if (!stopped) options.onEnded();
      }
    });
  };
  let mustReopen = false;
  const changeSoon = (must: boolean) => {
    mustReopen ||= must;
    window.clearTimeout(changing);
    changing = window.setTimeout(async () => {
      const now = (await listInputs()).map((input) => input.id).join();
      if (!mustReopen && now === known) return;
      mustReopen = false;
      reopen();
    }, 500);
  };
  const onDeviceChange = () => changeSoon(false);

  const stop = () => {
    if (stopped) return;
    stopped = true;
    window.clearTimeout(changing);
    navigator.mediaDevices.removeEventListener('devicechange', onDeviceChange);
    stream?.getTracks().forEach((track) => track.stop());
    worker?.terminate();
    void context.close();
  };
  options.signal.addEventListener('abort', stop, { once: true });

  try {
    void context.resume();
    await open();
    navigator.mediaDevices.addEventListener('devicechange', onDeviceChange);
    options.signal.throwIfAborted();
    const engine = new Worker(WORKER_URL);
    worker = engine;
    await loadModel(engine, options.onDownload);
    options.signal.throwIfAborted();

    let recognizer = 0;
    let waiting = 0;
    let dropped = 0;
    const setPhrases = (phrases: string[]) => {
      if (recognizer) engine.postMessage({ action: 'remove', recognizerId: String(recognizer) });
      recognizer++;
      waiting = 0;
      engine.postMessage({
        action: 'create',
        recognizerId: String(recognizer),
        sampleRate: context.sampleRate,
        grammar: JSON.stringify([...phrases, '[unk]']),
      });
    };

    engine.addEventListener('message', ({ data }: MessageEvent<WorkerMessage>) => {
      if (stopped || !data || data.recognizerId !== String(recognizer)) return;
      waiting = Math.max(0, waiting - 1);
      if (typeof data.result !== 'object') return;
      const isFinal = data.event === 'result';
      options.onHeard((isFinal ? data.result.text : data.result.partial) || '', isFinal);
    });
    setPhrases(options.phrases);

    const processor = context.createScriptProcessor(CHUNK, 1, 1);
    processor.onaudioprocess = ({ inputBuffer }) => {
      if (stopped) return;
      if (waiting >= MAX_WAITING) {
        if (++dropped === 20) options.onSlow?.();
        return;
      }
      waiting++;
      // Kaldi expects the range of 16-bit audio
      const data = inputBuffer.getChannelData(0).map((sample) => sample * 0x8000);
      engine.postMessage(
        { action: 'audioChunk', recognizerId: String(recognizer), data, sampleRate: inputBuffer.sampleRate },
        [data.buffer]
      );
    };
    meter.connect(processor);
    // It writes nothing to its output, so nothing is heard; without this Chrome doesn't run it
    processor.connect(context.destination);
    return {
      setPhrases,
      stop,
      setInput: (input) => {
        wanted = input;
        reopen();
      },
      peak: () => {
        meter.getFloatTimeDomainData(samples);
        return samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
      },
    };
  } catch (err) {
    stop();
    throw err;
  }
}
