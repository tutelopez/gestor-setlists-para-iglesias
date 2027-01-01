import { Check, Eraser, Hand, Pencil, Trash2, Undo2 } from 'lucide-react';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type RefObject,
} from 'react';
import type { ParsedLine } from '../lib/chords';
import {
  lineFinder,
  placeStroke,
  toPath,
  toRuns,
  touches,
  type Point,
  type SheetRow,
} from '../lib/drawing';
import type { Stroke } from '../types';

const COLORS: { id: Stroke['color']; name: string }[] = [
  { id: 'red', name: 'Rojo' },
  { id: 'blue', name: 'Azul' },
  { id: 'green', name: 'Verde' },
  { id: 'violet', name: 'Violeta' },
];

/** In letter sizes, so that a mark grows with the letters. */
const WIDTHS: { id: Stroke['width']; name: string; em: number }[] = [
  { id: 'thin', name: 'Fino', em: 0.11 },
  { id: 'thick', name: 'Grueso', em: 0.24 },
  { id: 'marker', name: 'Resaltador', em: 1 },
];

export interface Pen {
  tool: 'draw' | 'erase' | 'move';
  color: Stroke['color'];
  width: Stroke['width'];
}

export const FIRST_PEN: Pen = { tool: 'draw', color: 'red', width: 'thin' };

/** Width of a letter of the chord sheet, which has them all equal. */
const LETTER = 0.6;
const ERASER_REACH = 14;

/** Where each row of text is, measured on the page because every screen cuts the lines its own way. */
function measureRows(sheet: HTMLElement, lines: ParsedLine[], fontSize: number): SheetRow[] {
  const origin = sheet.getBoundingClientRect();
  const rows: SheetRow[] = [];
  for (const element of sheet.querySelectorAll<HTMLElement>('[data-line], [data-chords]')) {
    const index = Number(element.dataset.line ?? element.dataset.chords);
    const line = lines[index];
    if (!line || line.type === 'blank') continue;
    const block = element.getBoundingClientRect();
    const lineHeight = parseFloat(getComputedStyle(element).lineHeight) || fontSize * 1.6;
    let row: SheetRow | null = null;
    let letters = 0;
    const addPiece = (box: DOMRect, bottom: number, length: number, chords: boolean) => {
      const lyricY = bottom - lineHeight / 2 - origin.top;
      const left = box.left - origin.left;
      const from = letters * LETTER;
      if (!row || Math.abs(row.lyricY - lyricY) > lineHeight / 2) {
        row = {
          index,
          from,
          to: from,
          start: left - from * fontSize,
          textLeft: left,
          left: block.left - origin.left,
          right: block.right - origin.left,
          lyricY,
          chordY: null,
        };
        rows.push(row);
      }
      letters += length;
      row.to = letters * LETTER;
      if (chords) row.chordY = lyricY - lineHeight;
    };

    const pairs = element.querySelectorAll<HTMLElement>(':scope > .chord-pair');
    if (pairs.length) {
      for (const pair of pairs) {
        const box = pair.getBoundingClientRect();
        const length = Math.max(...[...pair.children].map((c) => c.textContent?.length ?? 0));
        addPiece(box, box.bottom, length, pair.childElementCount > 1);
      }
      continue;
    }
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const nodeStart = letters;
      for (const [word] of (node.textContent ?? '').matchAll(/\s+|\S+/g)) {
        const at = letters - nodeStart;
        if (word.trim()) {
          range.setStart(node, at);
          range.setEnd(node, at + word.length);
          const box = range.getBoundingClientRect();
          addPiece(box, (box.top + box.bottom + lineHeight) / 2, word.length, false);
        } else letters += word.length;
      }
    }
  }
  return rows;
}

const strokeWidth = (width: Stroke['width'], fontSize: number) =>
  Math.max(1.5, (WIDTHS.find((w) => w.id === width) ?? WIDTHS[0]).em * fontSize);

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

interface SheetDrawingProps {
  /** The song as it is written, and as it is on this screen. */
  songLines: ParsedLine[];
  lines: ParsedLine[];
  fontSize: number;
  strokes: Stroke[];
  scrollRef: RefObject<HTMLDivElement | null>;
  /** Set while drawing. */
  pen: Pen | null;
  onDraw: (stroke: Stroke) => void;
  onErase: (strokes: Stroke[]) => void;
}

/** What each person draws over the lyrics. It goes right after the sheet, in a `.sheet-layer`. */
export function SheetDrawing({
  songLines,
  lines,
  fontSize,
  strokes,
  scrollRef,
  pen,
  onDraw,
  onErase,
}: SheetDrawingProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const liveRef = useRef<SVGPathElement>(null);
  const [layout, setLayout] = useState<{ rows: SheetRow[]; width: number }>({ rows: [], width: 0 });
  const needed = Boolean(pen) || strokes.length > 0;

  useLayoutEffect(() => {
    const sheet = svgRef.current?.parentElement?.querySelector<HTMLElement>('.chord-sheet');
    if (!needed || !sheet) return;
    const measure = () =>
      setLayout({ rows: measureRows(sheet, lines, fontSize), width: sheet.clientWidth });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(sheet);
    void document.fonts?.ready.then(() => {
      if (sheet.isConnected) measure();
    });
    return () => observer.disconnect();
  }, [needed, lines, fontSize]);

  const find = useMemo(() => lineFinder(songLines, lines), [songLines, lines]);
  const placed = useMemo(
    () =>
      strokes.map((stroke) => ({
        stroke,
        paths: placeStroke(stroke, find, layout.rows, fontSize, layout.width),
      })),
    [strokes, find, layout, fontSize]
  );

  // One finger draws or erases; with two, the sheet moves
  const fingers = useRef(new Map<number, number>());
  const drawing = useRef<{ id: number; kind: string; points: Point[] } | null>(null);
  const moving = useRef(false);
  /** Erased by this finger, before the screen shows it. */
  const erased = useRef(new Set<string>());

  const showLive = (points: Point[]) => liveRef.current?.setAttribute('d', toPath(points));
  const pointOf = (e: PointerEvent): Point => {
    const box = svgRef.current!.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };
  const eraseAt = (point: Point) => {
    const touched = placed
      .filter(
        ({ stroke, paths }) =>
          !erased.current.has(stroke.id) &&
          touches(paths, point, ERASER_REACH + strokeWidth(stroke.width, fontSize) / 2)
      )
      .map(({ stroke }) => stroke);
    touched.forEach((stroke) => erased.current.add(stroke.id));
    onErase(touched);
  };

  const onDown = (e: PointerEvent) => {
    if (!pen || (e.pointerType === 'mouse' && e.button !== 0)) return;
    // The hand that rests on the screen while writing with a pen
    if (drawing.current?.kind === 'pen') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    fingers.current.set(e.pointerId, e.clientY);
    if (fingers.current.size > 1 && e.pointerType === 'touch') {
      moving.current = true;
      drawing.current = null;
      showLive([]);
      return;
    }
    const point = pointOf(e);
    drawing.current = { id: e.pointerId, kind: e.pointerType, points: [point] };
    erased.current.clear();
    if (pen.tool === 'erase') eraseAt(point);
    else showLive([point]);
  };

  const onMove = (e: PointerEvent) => {
    const previous = fingers.current.get(e.pointerId);
    if (previous === undefined) return;
    fingers.current.set(e.pointerId, e.clientY);
    if (moving.current) {
      scrollRef.current?.scrollBy({
        top: (previous - e.clientY) / fingers.current.size,
        behavior: 'auto',
      });
      return;
    }
    if (drawing.current?.id !== e.pointerId) return;
    const point = pointOf(e);
    const { points } = drawing.current;
    const last = points[points.length - 1];
    if (Math.hypot(point.x - last.x, point.y - last.y) < 1.5) return;
    points.push(point);
    if (pen?.tool === 'erase') eraseAt(point);
    else showLive(points);
  };

  const onUp = (e: PointerEvent, cancelled = false) => {
    fingers.current.delete(e.pointerId);
    if (!fingers.current.size) moving.current = false;
    if (drawing.current?.id !== e.pointerId) return;
    const { points } = drawing.current;
    drawing.current = null;
    showLive([]);
    if (cancelled || pen?.tool !== 'draw') return;
    const runs = toRuns(points, layout.rows, fontSize, lines);
    if (runs.length) onDraw({ id: newId(), color: pen.color, width: pen.width, runs });
  };

  useEffect(() => {
    fingers.current.clear();
    drawing.current = null;
    moving.current = false;
  }, [pen?.tool]);

  return (
    <>
      <svg ref={svgRef} className="sheet-drawing" aria-hidden="true">
        {placed.map(({ stroke, paths }) =>
          paths.length ? (
            <path
              key={stroke.id}
              d={paths.map(toPath).join('')}
              className={`stroke-${stroke.color} ${stroke.width === 'marker' ? 'marker' : ''}`}
              strokeWidth={strokeWidth(stroke.width, fontSize)}
            />
          ) : null
        )}
        {pen && (
          <path
            ref={liveRef}
            className={`stroke-${pen.color} ${pen.width === 'marker' ? 'marker' : ''}`}
            strokeWidth={strokeWidth(pen.width, fontSize)}
          />
        )}
      </svg>
      {pen && pen.tool !== 'move' && (
        <div
          className="drawing-surface"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={(e) => onUp(e)}
          onPointerCancel={(e) => onUp(e, true)}
        />
      )}
    </>
  );
}

const TOOLS = [
  { id: 'draw', name: 'Dibujar', icon: Pencil },
  { id: 'erase', name: 'Borrar', icon: Eraser },
  { id: 'move', name: 'Mover', icon: Hand },
] as const;

/** Takes the place of the controls of the atril while drawing. */
export function DrawingBar({
  pen,
  onPen,
  canUndo,
  onUndo,
  onEraseAll,
  onDone,
}: {
  pen: Pen;
  onPen: (pen: Pen) => void;
  canUndo: boolean;
  onUndo: () => void;
  /** Left out when there is nothing to erase. */
  onEraseAll?: () => void;
  onDone: () => void;
}) {
  return (
    <div className="drawing-bar" role="group" aria-label="Dibujar sobre la letra">
      <div className="drawing-options">
        {pen.tool === 'draw' && (
          <>
            <div className="row-wrap" role="group" aria-label="Color" style={{ gap: 0 }}>
              {COLORS.map(({ id, name }) => (
                <button
                  key={id}
                  type="button"
                  className={`pen-option stroke-${id}`}
                  aria-label={name}
                  aria-pressed={pen.color === id}
                  onClick={() => onPen({ ...pen, color: id })}
                >
                  <span className="pen-color" />
                </button>
              ))}
            </div>
            <div className="row-wrap" role="group" aria-label="Grosor" style={{ gap: 0 }}>
              {WIDTHS.map(({ id, name, em }) => (
                <button
                  key={id}
                  type="button"
                  className={`pen-option stroke-${pen.color}`}
                  aria-label={name}
                  aria-pressed={pen.width === id}
                  onClick={() => onPen({ ...pen, width: id })}
                >
                  <span
                    className={`pen-width ${id === 'marker' ? 'marker' : ''}`}
                    style={{ height: Math.round(em * 18) }}
                  />
                </button>
              ))}
            </div>
          </>
        )}
        {pen.tool === 'erase' && (
          <>
            <span className="drawing-hint">Toca un dibujo para borrarlo</span>
            {onEraseAll && (
              <button type="button" className="btn btn-sm btn-tinted" onClick={onEraseAll}>
                <Trash2 size={18} /> Borrar todo
              </button>
            )}
          </>
        )}
        {pen.tool === 'move' && (
          <span className="drawing-hint">
            Desliza para mover la letra. También puedes con dos dedos mientras dibujas
          </span>
        )}
      </div>
      <div className="drawing-tools">
        {TOOLS.map(({ id, name, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className={`btn btn-sm ${pen.tool === id ? 'btn-ink' : 'btn-tinted'}`}
            aria-label={name}
            aria-pressed={pen.tool === id}
            onClick={() => onPen({ ...pen, tool: id })}
          >
            <Icon size={18} /> <span className="tablet-only">{name}</span>
          </button>
        ))}
        <button
          type="button"
          className="btn btn-sm btn-tinted"
          aria-label="Deshacer"
          disabled={!canUndo}
          onClick={onUndo}
        >
          <Undo2 size={18} /> <span className="tablet-only">Deshacer</span>
        </button>
        <button type="button" className="btn btn-sm btn-primary drawing-done" onClick={onDone}>
          <Check size={18} /> Listo
        </button>
      </div>
    </div>
  );
}
