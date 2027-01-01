import { useEffect, useMemo, useRef, useState } from 'react';
import type { Stroke } from '../types';
import { addStroke, hasRoom, NO_EDITS, removeStroke, withEdits, type DrawingEdits } from './drawing';

/** Each save counts against the free daily limit, so a few strokes go together in one. */
const SAVE_AFTER_MS = 4000;

interface Step {
  strokes: Stroke[];
  drawn: boolean;
}

interface Options {
  songId: string;
  saved: Stroke[];
  drawing: boolean;
  save: (songId: string, change: (saved: Stroke[]) => Stroke[]) => Promise<void>;
  onError: (message: string) => void;
}

/** What this person has drawn on a song: shown at once, and saved a moment later. */
export function useDrawing(options: Options) {
  const { songId, saved, drawing } = options;
  const latest = useRef(options);
  latest.current = options;
  const [state, setState] = useState({ songId, edits: NO_EDITS, steps: [] as Step[] });
  const current = state.songId === songId ? state : { songId, edits: NO_EDITS, steps: [] };
  const unsaved = useRef<{ songId: string; edits: DrawingEdits } | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const flush = () => {
    window.clearTimeout(timer.current);
    const pending = unsaved.current;
    if (!pending) return;
    unsaved.current = null;
    latest.current
      .save(pending.songId, (before) => withEdits(before, pending.edits))
      .catch(() => latest.current.onError('No se pudieron guardar tus dibujos'));
  };

  const strokes = useMemo(() => withEdits(saved, current.edits), [saved, current.edits]);

  const apply = (step: Step, steps: Step[]) => {
    const change = step.drawn ? addStroke : removeStroke;
    const edits = step.strokes.reduce(change, current.edits);
    setState({ songId, edits, steps });
    unsaved.current = { songId, edits };
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, SAVE_AFTER_MS);
  };
  const act = (step: Step) => apply(step, [...current.steps, step]);

  // Nothing is lost by changing song, closing the atril or leaving the app
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [songId]);

  useEffect(() => {
    if (!drawing) flush();
  }, [drawing]);

  // Once saved, what counts is what is saved: another device may erase it
  const settled =
    !drawing &&
    current.edits !== NO_EDITS &&
    strokes.length === saved.length &&
    strokes.every((stroke, i) => stroke.id === saved[i].id);
  useEffect(() => {
    if (settled) setState({ songId, edits: NO_EDITS, steps: [] });
  }, [settled, songId]);

  return {
    strokes,
    add: (stroke: Stroke) => {
      if (hasRoom(strokes, stroke)) act({ strokes: [stroke], drawn: true });
      else latest.current.onError('Ya no caben más dibujos en esta canción. Borra alguno');
    },
    erase: (erased: Stroke[]) => {
      if (erased.length) act({ strokes: erased, drawn: false });
    },
    canUndo: current.steps.length > 0,
    undo: () => {
      const last = current.steps[current.steps.length - 1];
      if (last) apply({ ...last, drawn: !last.drawn }, current.steps.slice(0, -1));
    },
  };
}
