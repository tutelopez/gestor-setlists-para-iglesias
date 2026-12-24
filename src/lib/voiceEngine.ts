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

async function openMicrophone(): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({
      // These are made for calls, and take the singing for noise
      audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: true },
    });
  } catch (err) {
    throw fail((err as DOMException)?.name === 'NotAllowedError' ? 'permission' : 'microphone');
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
  let worker: Worker | null = null;
  let stopped = false;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    stream?.getTracks().forEach((track) => track.stop());
    worker?.terminate();
    void context.close();
  };
  options.signal.addEventListener('abort', stop, { once: true });

  try {
    void context.resume();
    stream = await openMicrophone();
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

    const source = context.createMediaStreamSource(stream);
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
    source.connect(processor);
    // It writes nothing to its output, so nothing is heard; without this Chrome doesn't run it
    processor.connect(context.destination);
    stream.getAudioTracks()[0]?.addEventListener('ended', () => {
      if (!stopped) options.onEnded();
    });
    return { setPhrases, stop };
  } catch (err) {
    stop();
    throw err;
  }
}
