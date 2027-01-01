import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { ParsedLine } from './chords';
import { clampSize, findFit, type SheetFit } from './sheetFit';

/** Each device keeps its own size: a phone and a tablet don't need the same. */
const STORAGE_KEY = 'ipc_sheet_size_v1';
/** Two fingers resting on the screen are not a zoom until they move apart this much. */
const PINCH_START = 0.06;

interface SavedSize {
  size?: number;
  fit?: boolean;
}

function readSaved(): SavedSize {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') as SavedSize | null;
    return {
      size: Number.isFinite(saved?.size) ? clampSize(Number(saved?.size)) : undefined,
      fit: saved?.fit === true,
    };
  } catch {
    return {};
  }
}

const sheetIn = (container: HTMLElement) => container.querySelector<HTMLElement>('.chord-sheet');

/** Keeps under the fingers the line that was there before the letters changed size. */
function holdPlace(container: HTMLElement, sheet: HTMLElement, x: number, y: number) {
  let line: Element | null = null;
  let nearest = Infinity;
  for (const child of sheet.children) {
    const box = child.getBoundingClientRect();
    const away =
      Math.max(box.left - x, 0, x - box.right) + Math.max(box.top - y, 0, y - box.bottom);
    if (away < nearest) {
      nearest = away;
      line = child;
    }
  }
  if (!line) return () => {};
  const held = line;
  const before = held.getBoundingClientRect();
  const part = before.height ? (y - before.top) / before.height : 0;
  return () => {
    const now = held.getBoundingClientRect();
    container.scrollTop += now.top + part * now.height - y;
  };
}

interface Options {
  scrollRef: RefObject<HTMLDivElement | null>;
  /** What the sheet shows: with another song or key, the whole song is measured again. */
  lines: ParsedLine[];
  defaultSize: () => number;
  /** While something else needs the usual size, such as choosing a line to touch. */
  paused: boolean;
  /** Two fingers are doing something else. */
  noPinch?: boolean;
}

/** The size of the letters in the atril: by hand, with two fingers, or the whole song in view. */
export function useSheetSize({ scrollRef, lines, defaultSize, paused, noPinch }: Options) {
  const [saved] = useState(readSaved);
  const [size, setSize] = useState(() => saved.size ?? defaultSize());
  const [chosen, setChosen] = useState(saved.size !== undefined);
  const [fit, setFit] = useState(Boolean(saved.fit));
  const [fitted, setFitted] = useState<SheetFit | null>(null);
  const fitting = fit && !paused;
  const shownSize = fitting && fitted ? fitted.size : size;

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ size: chosen ? size : undefined, fit }));
    } catch {
      // It lasts until the app closes
    }
  }, [size, chosen, fit]);

  const choose = (next: number) => {
    setSize(clampSize(next));
    setChosen(true);
    setFit(false);
  };

  const shownRef = useRef(shownSize);
  const chooseRef = useRef(choose);
  const noPinchRef = useRef(noPinch);
  /** Puts the sheet back in place once the letters have their new size. */
  const placeRef = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    shownRef.current = shownSize;
    chooseRef.current = choose;
    noPinchRef.current = noPinch;
  });

  // Measured on the sheet itself, again whenever the room or what is in it changes
  useLayoutEffect(() => {
    const container = scrollRef.current;
    if (!fitting || !container) return;
    const inner = container.firstElementChild as HTMLElement;
    let measured = '';
    const measure = () => {
      const sheet = sheetIn(container);
      if (!sheet || !container.clientHeight) return;
      const { fontSize, columnCount } = sheet.style;
      const found = findFit(sheet.clientWidth, (nextSize, columns) => {
        sheet.style.fontSize = `${nextSize}px`;
        sheet.style.columnCount = String(columns);
        return container.scrollHeight <= container.clientHeight;
      });
      // Back to what React wrote, which is what it compares with
      sheet.style.fontSize = fontSize;
      sheet.style.columnCount = columnCount;
      const key = JSON.stringify(found);
      if (key === measured) return;
      measured = key;
      setFitted(found);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    observer.observe(inner);
    void document.fonts?.ready.then(() => observer.observe(container));
    return () => observer.disconnect();
  }, [fitting, lines]);

  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;
    let pinch: { apart: number; size: number; next: number | null } | null = null;
    let frame = 0;

    const spread = (touches: TouchList) =>
      Math.hypot(
        touches[0].clientX - touches[1].clientX,
        touches[0].clientY - touches[1].clientY
      );

    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 2 || noPinchRef.current || !sheetIn(container)) return;
      // Neither the zoom of the browser nor its scroll
      if (e.cancelable) e.preventDefault();
      pinch = { apart: spread(e.touches), size: shownRef.current, next: null };
    };
    const onMove = (e: TouchEvent) => {
      if (!pinch || e.touches.length !== 2) return;
      if (e.cancelable) e.preventDefault();
      const ratio = spread(e.touches) / Math.max(1, pinch.apart);
      if (pinch.next === null && Math.abs(ratio - 1) < PINCH_START) return;
      pinch.next = Math.round(clampSize(pinch.size * ratio) * 2) / 2;
      const x = (e.touches[0].clientX + e.touches[1].clientX) / 2;
      const y = (e.touches[0].clientY + e.touches[1].clientY) / 2;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const sheet = sheetIn(container);
        if (!sheet || !pinch || pinch.next === null || pinch.next === shownRef.current) return;
        placeRef.current = holdPlace(container, sheet, x, y);
        chooseRef.current(pinch.next);
      });
    };
    const onEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) pinch = null;
    };
    container.addEventListener('touchstart', onStart, { passive: false });
    container.addEventListener('touchmove', onMove, { passive: false });
    container.addEventListener('touchend', onEnd);
    container.addEventListener('touchcancel', onEnd);
    return () => {
      cancelAnimationFrame(frame);
      container.removeEventListener('touchstart', onStart);
      container.removeEventListener('touchmove', onMove);
      container.removeEventListener('touchend', onEnd);
      container.removeEventListener('touchcancel', onEnd);
    };
  }, []);

  useLayoutEffect(() => {
    placeRef.current?.();
    placeRef.current = null;
  }, [shownSize, fitting]);

  return {
    size: shownSize,
    /** Set only while the whole song is kept in view. */
    columns: fitting ? (fitted?.columns ?? 1) : undefined,
    fitting,
    fit,
    /** The song is so long that even with the smallest letters part of it is out of view. */
    tooLong: fitting && fitted?.fits === false,
    setFit,
    step: (by: number) => choose(Math.round(shownSize) + by),
  };
}
