import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { ParsedLine } from './chords';
import { saveInput, savedInput, type AudioInput } from './audioInput';
import { isVoiceDownloaded, isVoiceSupported, startVoice, type VoiceError, type VoiceListener } from './voiceEngine';
import { buildVoiceGuide, createVoiceFollower, type VoiceFollower } from './voiceFollow';

/** The line being sung stays here, as a part of the height, so that what comes next is in view. */
const READING_POINT = 0.3;
/** After someone moves the sheet by hand, it doesn't move on its own for a while. */
const HANDS_OFF_MS = 2500;

/** The button says "Nuevo" until it has worked once on this device. */
const TRIED_KEY = 'ipc_voice_follow_tried_v1';

function wasTried(): boolean {
  try {
    return localStorage.getItem(TRIED_KEY) === '1';
  } catch {
    return false;
  }
}

export type VoiceState = 'off' | 'starting' | 'listening';

const ERRORS: Record<VoiceError, string> = {
  permission: 'Permite el micrófono en el navegador para seguir la voz',
  microphone: 'No se pudo usar el micrófono. Quizá lo usa otra app',
  download: 'No se pudo descargar. Revisa la conexión y vuelve a intentarlo',
  unsupported: 'Este navegador no puede seguir la voz',
};

interface Options {
  lines: ParsedLine[];
  scrollRef: RefObject<HTMLDivElement | null>;
  onError: (message: string) => void;
}

export function useVoiceFollow({ lines, scrollRef, onError }: Options) {
  const [state, setState] = useState<VoiceState>('off');
  const [currentLine, setCurrentLine] = useState<number | null>(null);
  /** Percent of the first download, or null when nothing is downloading. */
  const [download, setDownload] = useState<number | null>(null);
  const [inputs, setInputs] = useState<AudioInput[]>([]);
  /** The input that was chosen and is connected, or null for the automatic one. */
  const [input, setInput] = useState<AudioInput | null>(null);
  /** The words that arrive are enough to follow the song. */
  const [isClear, setIsClear] = useState(true);
  const [asking, setAsking] = useState(false);
  const downloadedRef = useRef(false);
  const [isNew, setIsNew] = useState(() => !wasTried());
  const guide = useMemo(() => buildVoiceGuide(lines), [lines]);
  const songText = guide.phrases.join('\n');

  const abortRef = useRef<AbortController | null>(null);
  const listenerRef = useRef<VoiceListener | null>(null);
  const followerRef = useRef<VoiceFollower | null>(null);
  const handsRef = useRef(0);
  const lineRef = useRef<number | null>(null);
  const phrasesRef = useRef(guide.phrases);
  phrasesRef.current = guide.phrases;

  const lineAt = (index: number) =>
    scrollRef.current?.querySelector<HTMLElement>(`[data-line="${index}"]`) ?? null;

  const show = (index: number | null) => {
    lineRef.current = index;
    setCurrentLine(index);
  };

  const stop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    listenerRef.current = null;
    show(null);
    setIsClear(true);
    setDownload(null);
    setState('off');
  };

  // The sheet changes with the key, a note or the song: the place is kept only in the same song
  const songTextRef = useRef(songText);
  useEffect(() => {
    followerRef.current = createVoiceFollower(guide);
    if (songTextRef.current === songText) {
      if (lineRef.current !== null) followerRef.current.moveTo(lineRef.current);
      return;
    }
    songTextRef.current = songText;
    show(null);
    setIsClear(true);
    if (guide.phrases.length) listenerRef.current?.setPhrases(guide.phrases);
    else if (abortRef.current) stop();
  }, [guide, songText]);

  // Known before the button is touched: Safari needs the microphone to start with the touch itself
  useEffect(() => {
    void isVoiceDownloaded().then((downloaded) => {
      downloadedRef.current = downloaded;
    });
    return () => abortRef.current?.abort();
  }, []);

  const start = async () => {
    const abort = new AbortController();
    abortRef.current = abort;
    setState('starting');
    const phrases = phrasesRef.current;
    try {
      const listener = await startVoice({
        phrases,
        input: savedInput(),
        onInputs: (available, inUse) => {
          if (abort.signal.aborted) return;
          setInputs(available);
          setInput(inUse);
          const wanted = savedInput();
          if (wanted && !inUse) onError(`No se encontró "${wanted.name}". Escucha por la entrada automática`);
        },
        signal: abort.signal,
        onDownload: (percent) => {
          if (!abort.signal.aborted) setDownload(percent);
        },
        onHeard: (text, isFinal) => {
          const found = followerRef.current?.hear(text, isFinal, performance.now()) ?? null;
          setIsClear(followerRef.current?.isClear() ?? true);
          if (found === null || Date.now() < handsRef.current) return;
          show(found);
        },
        onSlow: () => onError('Este dispositivo va lento y puede seguir la voz con retraso'),
        onEnded: () => {
          stop();
          onError(ERRORS.microphone);
        },
      });
      listenerRef.current = listener;
      if (phrasesRef.current !== phrases) listener.setPhrases(phrasesRef.current);
      setState('listening');
      setDownload(null);
      downloadedRef.current = true;
      setIsNew(false);
      try {
        localStorage.setItem(TRIED_KEY, '1');
      } catch {
        // It will say "Nuevo" again
      }
    } catch (err) {
      if (abort.signal.aborted && abortRef.current !== abort) return;
      stop();
      onError(ERRORS[(err as Error).message as VoiceError] ?? ERRORS.download);
    }
  };

  const toggle = () => {
    if (abortRef.current) stop();
    else if (downloadedRef.current || !isVoiceSupported()) void start();
    else if (!navigator.onLine) onError('La primera vez necesita internet para descargar');
    else setAsking(true);
  };

  // Keeps the line being sung at the reading point
  useEffect(() => {
    const container = scrollRef.current;
    const element = currentLine === null ? null : lineAt(currentLine);
    if (!container || !element) return;
    const offset = element.getBoundingClientRect().top - container.getBoundingClientRect().top;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    container.scrollBy({
      top: offset - container.clientHeight * READING_POINT,
      behavior: calm ? 'auto' : 'smooth',
    });
  }, [currentLine]);

  // Moving the sheet by hand corrects it: it goes on from the line left at the reading point
  useEffect(() => {
    const container = scrollRef.current;
    if (state !== 'listening' || !container) return;
    let startTop: number | null = null;
    let wheelEnd: number | undefined;
    const settle = () => {
      const box = container.getBoundingClientRect();
      const target = box.top + container.clientHeight * READING_POINT;
      let nearest: number | null = null;
      let best = Infinity;
      container.querySelectorAll<HTMLElement>('.lyric-line[data-line]').forEach((element) => {
        const distance = Math.abs(element.getBoundingClientRect().top - target);
        if (distance < best) {
          best = distance;
          nearest = Number(element.dataset.line);
        }
      });
      if (nearest === null) return;
      followerRef.current?.moveTo(nearest);
      lineRef.current = nearest;
    };
    const onStart = () => {
      startTop = container.scrollTop;
      handsRef.current = Infinity;
    };
    const onEnd = () => {
      const moved = startTop !== null && Math.abs(container.scrollTop - startTop) > 24;
      startTop = null;
      handsRef.current = moved ? Date.now() + HANDS_OFF_MS : 0;
      // The sheet keeps sliding for a moment after the finger leaves
      if (moved) window.setTimeout(settle, HANDS_OFF_MS / 2);
    };
    const onWheel = () => {
      handsRef.current = Date.now() + HANDS_OFF_MS;
      window.clearTimeout(wheelEnd);
      wheelEnd = window.setTimeout(settle, 300);
    };
    container.addEventListener('touchstart', onStart, { passive: true });
    container.addEventListener('touchend', onEnd);
    container.addEventListener('touchcancel', onEnd);
    container.addEventListener('wheel', onWheel, { passive: true });
    return () => {
      handsRef.current = 0;
      window.clearTimeout(wheelEnd);
      container.removeEventListener('touchstart', onStart);
      container.removeEventListener('touchend', onEnd);
      container.removeEventListener('touchcancel', onEnd);
      container.removeEventListener('wheel', onWheel);
    };
  }, [state]);

  return {
    state,
    currentLine,
    isClear,
    isNew,
    canFollow: guide.phrases.length > 0,
    toggle,
    download,
    inputs,
    input,
    chooseInput: (chosen: AudioInput | null) => {
      saveInput(chosen);
      listenerRef.current?.setInput(chosen);
    },
    peak: () => listenerRef.current?.peak() ?? 0,
    asking,
    answer: (accepted: boolean) => {
      setAsking(false);
      if (accepted) void start();
    },
    stop,
    /** Whoever directs live went to another part: go on listening from there. */
    moveTo: (line: number) => {
      followerRef.current?.moveTo(line);
      lineRef.current = line;
      setCurrentLine(null);
    },
  };
}
