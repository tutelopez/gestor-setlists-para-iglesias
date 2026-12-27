import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { LiveSession } from '../types';
import type { ParsedLine } from './chords';
import { indexOfPlace, liveSections, placeOf, sectionAt, TOP, type LivePlace } from './live';

/** Where the line being read stays, as a part of the height. The same as following the voice. */
const READING_POINT = 0.3;
/** A part that someone chose starts near the top, to see as much of it as fits. */
const SECTION_POINT = 0.04;
/** After someone moves the sheet by hand, whoever directs doesn't move it for a while. */
const HANDS_OFF_MS = 2500;
/** Firestore takes about one change a second of the same document. */
const SEND_EVERY_MS = 1000;
const SCROLL_KEYS = ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '];

export type SendPlace = (place: LivePlace, via: NonNullable<LiveSession['via']>) => void;

interface Options {
  songId: string;
  /** Changes when the atril opens the song again from the top, as with another key. */
  opening: string;
  lines: ParsedLine[];
  scrollRef: RefObject<HTMLDivElement | null>;
  /** Whoever this device follows, only while both are in the same song. */
  followed: LiveSession | null;
  /** Following the voice with its own microphone, it only obeys the parts someone taps. */
  voiceOn: boolean;
  voiceLine: number | null;
  onVoiceMove: (line: number) => void;
  /** The sheet is sliding on its own ("Bajar sola"). */
  sliding: boolean;
  /** Set in the device that directs. */
  send?: SendPlace;
}

/** Keeps the lyrics of the team in the same place, whatever the size of each screen. */
export function useLiveLyrics(options: Options) {
  const { songId, lines, scrollRef, followed, voiceOn, voiceLine, sliding, send } = options;
  const latest = useRef(options);
  latest.current = options;
  const sections = useMemo(() => liveSections(lines), [lines]);
  /** Last line reached live, in this sheet; -1 is the top. */
  const [place, setPlace] = useState({ songId, index: -1, marked: false });
  if (place.songId !== songId) setPlace({ songId, index: -1, marked: false });

  const handsUntil = useRef(0);
  const sentRef = useRef('');
  useEffect(() => {
    sentRef.current = '';
  }, [songId]);

  const sendIndex = (index: number, via: NonNullable<LiveSession['via']>) => {
    const { send: sendNow, lines: sheet, songId: song } = latest.current;
    if (!sendNow) return;
    const next = placeOf(sheet, index);
    const id = `${song}|${next.line}|${next.nth}`;
    if (via !== 'section' && id === sentRef.current) return;
    sentRef.current = id;
    sendNow(next, via);
  };

  const scrollToLine = (index: number, point: number) => {
    const container = scrollRef.current;
    if (!container) return;
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ? 'auto'
      : 'smooth';
    if (index < 0) {
      container.scrollTo({ top: 0, behavior });
      return;
    }
    // Chords and notes are not marked: the nearest line below them is
    let element: HTMLElement | null = null;
    for (let i = index; i < latest.current.lines.length && !element; i++) {
      element = container.querySelector<HTMLElement>(`[data-line="${i}"]`);
    }
    if (!element) return;
    const offset = element.getBoundingClientRect().top - container.getBoundingClientRect().top;
    container.scrollBy({ top: offset - container.clientHeight * point, behavior });
  };

  /** Someone chose a part here: this sheet goes there, and with it the team. */
  const goToSection = (index: number) => {
    handsUntil.current = 0;
    setPlace({ songId, index, marked: true });
    scrollToLine(index, SECTION_POINT);
    if (voiceOn) latest.current.onVoiceMove(index);
    sendIndex(index, 'section');
  };

  // Moved by whoever this device follows
  const followedAt = followed?.updatedAt;
  useEffect(() => {
    if (!followed || followed.line === undefined) return;
    const { via = 'scroll' } = followed;
    if (via !== 'section' && (voiceOn || Date.now() < handsUntil.current)) return;
    const index = indexOfPlace(lines, { line: followed.line, nth: followed.nth ?? 0 });
    if (index === null) return;
    setPlace({ songId, index, marked: via !== 'scroll' });
    scrollToLine(index, via === 'section' ? SECTION_POINT : READING_POINT);
    if (voiceOn) latest.current.onVoiceMove(index);
    // A leader who follows multimedia passes it on to those who follow the leader
    sendIndex(index, via);
    // The key and the notes change the sheet, but not the place
  }, [songId, options.opening, followedAt, followed?.leaderUid, voiceOn, lines.length]);

  const directs = Boolean(send);
  useEffect(() => {
    if (!directs || voiceLine === null) return;
    setPlace({ songId, index: voiceLine, marked: false });
    sendIndex(voiceLine, 'voice');
  }, [directs, voiceLine, songId]);

  // Moved by hand
  const listens = directs || Boolean(followed);
  useEffect(() => {
    const container = scrollRef.current;
    if (!container || !listens) return;
    let timer: number | undefined;
    let lastSent = 0;
    /** Side of the last line sent: with two columns, it goes on in the same one. */
    let column: number | null = null;

    const readingLine = (): number => {
      if (container.scrollTop < 8) return -1;
      const marked = [...container.querySelectorAll<HTMLElement>('[data-line]')];
      if (!marked.length) return -1;
      if (container.scrollTop + container.clientHeight >= container.scrollHeight - 4) {
        return Number(marked[marked.length - 1].dataset.line);
      }
      const target = container.getBoundingClientRect().top + container.clientHeight * READING_POINT;
      const boxes = marked.map((element) => ({ element, box: element.getBoundingClientRect() }));
      const inColumn = boxes.filter(({ box }) => column === null || Math.abs(box.left - column) < 40);
      const best = (inColumn.length ? inColumn : boxes).reduce((a, b) =>
        Math.abs(b.box.top - target) < Math.abs(a.box.top - target) ? b : a
      );
      column = best.box.left;
      return Number(best.element.dataset.line);
    };

    const sendNow = () => {
      timer = undefined;
      lastSent = Date.now();
      const index = readingLine();
      setPlace({ songId: latest.current.songId, index, marked: false });
      sendIndex(index, 'scroll');
    };
    const onScroll = () => {
      if (!latest.current.send || timer !== undefined) return;
      if (!latest.current.sliding && Date.now() >= handsUntil.current) return;
      timer = window.setTimeout(sendNow, Math.max(120, lastSent + SEND_EVERY_MS - Date.now()));
    };

    let startTop: number | null = null;
    const hold = () => {
      startTop = container.scrollTop;
      handsUntil.current = Infinity;
    };
    const release = () => {
      if (startTop === null) return;
      const moved = Math.abs(container.scrollTop - startTop) > 24;
      startTop = null;
      // The sheet keeps sliding for a moment after the finger leaves
      handsUntil.current = moved ? Date.now() + HANDS_OFF_MS : 0;
    };
    const onWheel = () => {
      handsUntil.current = Date.now() + HANDS_OFF_MS;
    };
    const onPointer = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') hold();
    };
    // Letting go of the scroll bar is not always told
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.buttons === 0) release();
    };
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest?.('input, textarea, select, button, dialog');
      if (!typing && SCROLL_KEYS.includes(e.key)) onWheel();
    };
    container.addEventListener('scroll', onScroll, { passive: true });
    container.addEventListener('touchstart', hold, { passive: true });
    container.addEventListener('touchend', release);
    container.addEventListener('touchcancel', release);
    container.addEventListener('wheel', onWheel, { passive: true });
    container.addEventListener('pointerdown', onPointer);
    window.addEventListener('pointerup', release);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('keydown', onKey);
    return () => {
      handsUntil.current = 0;
      window.clearTimeout(timer);
      container.removeEventListener('scroll', onScroll);
      container.removeEventListener('touchstart', hold);
      container.removeEventListener('touchend', release);
      container.removeEventListener('touchcancel', release);
      container.removeEventListener('wheel', onWheel);
      container.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('keydown', onKey);
    };
  }, [listens, songId]);

  const current = place.songId === songId ? place : { index: -1, marked: false };
  return {
    sections,
    /** Position in `sections` of the part being played. */
    currentSection: sectionAt(sections, current.index),
    /** Line to highlight, when someone chose it or sang it. */
    markedLine: current.marked && listens && current.index >= 0 ? current.index : null,
    /** To send with a change of key, which must not move the team. */
    currentPlace: (): LivePlace => (current.index < 0 ? TOP : placeOf(lines, current.index)),
    goToSection,
  };
}
