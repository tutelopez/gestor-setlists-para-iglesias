import type { Stroke, StrokeRun } from '../types';
import type { ParsedLine } from './chords.ts';

/** One song's drawings share a Firestore document with the notes, which can't pass 1 MB. */
export const MAX_STROKES = 300;
const MAX_SAVED_LENGTH = 600_000;

export const hasRoom = (strokes: Stroke[], next: Stroke) =>
  strokes.length < MAX_STROKES &&
  JSON.stringify(strokes).length + JSON.stringify(next).length < MAX_SAVED_LENGTH;

export interface Point {
  x: number;
  y: number;
}

/**
 * One row of text as it is on this screen, in pixels of the sheet. A line that doesn't fit has
 * several. `from` and `to` say which stretch of the whole line it is, in letter sizes (em).
 */
export interface SheetRow {
  /** Position of its line in the sheet. */
  index: number;
  from: number;
  to: number;
  /** Where the whole line would start if this row were not cut. */
  start: number;
  textLeft: number;
  left: number;
  right: number;
  /** Middle of the words, and of the chords above them if it has any. */
  lyricY: number;
  chordY: number | null;
}

/* ---- Which line of the song a stroke is on ---- */

interface Mark {
  index: number;
  source: number;
  anchor: string;
}

const MAX_ANCHOR = 80;

const wordsOf = (line?: ParsedLine) =>
  (line?.text.trim().replace(/\s+x\d+$/, '') || '').slice(0, MAX_ANCHOR);

/** The lines that can carry a stroke. Chords change with the key: their anchor is what follows. */
export function markableLines(lines: ParsedLine[]): Mark[] {
  return lines.flatMap((line, index): Mark[] => {
    if (line.source < 0 || line.personal) return [];
    if (line.type === 'lyric' || line.type === 'section') {
      return [{ index, source: line.source, anchor: wordsOf(line) }];
    }
    if (line.type !== 'chord' || lines[index + 1]?.type === 'lyric') return [];
    const next = lines.slice(index).find((l) => l.type === 'lyric' || l.type === 'section');
    return [{ index, source: line.source, anchor: `♪${wordsOf(next)}`.slice(0, MAX_ANCHOR) }];
  });
}

/** From 0 to 1: how many pairs of letters two lines share. */
function likeness(a: string, b: string): number {
  const pairs = (text: string) => {
    const clean = text.toLowerCase();
    return Array.from({ length: Math.max(0, clean.length - 1) }, (_, i) => clean.slice(i, i + 2));
  };
  const first = pairs(a);
  const rest = pairs(b);
  const total = first.length + rest.length;
  let shared = 0;
  for (const pair of first) {
    const at = rest.indexOf(pair);
    if (at === -1) continue;
    rest.splice(at, 1);
    shared++;
  }
  return total ? (2 * shared) / total : 0;
}

function nearest(marks: Mark[], source: number): Mark | undefined {
  return marks.reduce<Mark | undefined>(
    (best, mark) =>
      !best || Math.abs(mark.source - source) < Math.abs(best.source - source) ? mark : best,
    undefined
  );
}

/**
 * Finds the line of a stroke in the sheet, in every place where it is. The leader may have added
 * lines or corrected the words, and a service may play the parts in another order.
 */
export function lineFinder(songLines: ParsedLine[], sheetLines: ParsedLine[]) {
  const song = markableLines(songLines);
  const sheet = markableLines(sheetLines);
  const known = new Map<string, number[]>();

  const find = ({ line, anchor }: StrokeRun): number[] => {
    let now =
      song.find((mark) => mark.source === line && mark.anchor === anchor) ??
      nearest(song.filter((mark) => mark.anchor === anchor), line);
    if (!now) {
      const scored = song
        .map((mark) => ({ mark, score: likeness(mark.anchor, anchor) }))
        .filter(({ score }) => score >= 0.6);
      const top = Math.max(...scored.map(({ score }) => score));
      now = nearest(scored.filter(({ score }) => score === top).map(({ mark }) => mark), line);
    }
    if (!now) return [];
    const { source, anchor: words } = now;
    const here = sheet.filter((mark) => mark.source === source);
    if (here.length) return here.map((mark) => mark.index);
    // A repeated chorus is shown only once when the service has its own order
    const same = nearest(sheet.filter((mark) => mark.anchor === words), source);
    return sheet.filter((mark) => mark.source === same?.source).map((mark) => mark.index);
  };

  return (run: StrokeRun): number[] => {
    const key = `${run.line}|${run.anchor}`;
    const found = known.get(key) ?? find(run);
    known.set(key, found);
    return found;
  };
}

/* ---- Points, saved as text in hundredths of a letter size: "12,-40 15,-42" ---- */

const encode = (points: Point[]) =>
  points.map(({ x, y }) => `${Math.round(x * 100)},${Math.round(y * 100)}`).join(' ');

const decode = (text: string): Point[] =>
  text.split(' ').flatMap((pair) => {
    const [x, y] = pair.split(',').map(Number);
    return Number.isFinite(x) && Number.isFinite(y) ? [{ x: x / 100, y: y / 100 }] : [];
  });

function toSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

/** Leaves out the points that don't change the shape (Ramer-Douglas-Peucker). */
function simplify(points: Point[], tolerance: number): Point[] {
  if (points.length < 3) return points;
  const keep = new Set([0, points.length - 1]);
  const pending: [number, number][] = [[0, points.length - 1]];
  while (pending.length) {
    const [from, to] = pending.pop()!;
    let far = -1;
    let most = tolerance;
    for (let i = from + 1; i < to; i++) {
      const away = toSegment(points[i], points[from], points[to]);
      if (away > most) {
        most = away;
        far = i;
      }
    }
    if (far === -1) continue;
    keep.add(far);
    pending.push([from, far], [far, to]);
  }
  return points.filter((_, i) => keep.has(i));
}

/** Adds points in a long straight stretch, so that each line it crosses gets its own. */
function fillGaps(points: Point[], step: number): Point[] {
  return points.flatMap((point, i) => {
    const previous = points[i - 1];
    if (!previous) return [point];
    const steps = Math.ceil(Math.hypot(point.x - previous.x, point.y - previous.y) / step);
    return Array.from({ length: Math.max(1, steps) }, (_, n) => {
      const t = (n + 1) / Math.max(1, steps);
      return {
        x: previous.x + (point.x - previous.x) * t,
        y: previous.y + (point.y - previous.y) * t,
      };
    });
  });
}

/* ---- From the finger to the song ---- */

function awayFrom(row: SheetRow, { x, y }: Point): number {
  const aside = Math.max(row.left - x, 0, x - row.right);
  const words = Math.abs(y - row.lyricY);
  return aside + (row.chordY === null ? words : Math.min(words, Math.abs(y - row.chordY)));
}

const closest = (rows: SheetRow[], point: Point) =>
  rows.reduce((best, row) => (awayFrom(row, point) < awayFrom(best, point) ? row : best));

/** What a stroke is on, so that it can be drawn again with another size, width, key or order. */
export function toRuns(
  drawn: Point[],
  rows: SheetRow[],
  fontSize: number,
  lines: ParsedLine[]
): StrokeRun[] {
  if (!drawn.length || !rows.length) return [];
  const xs = drawn.map((p) => p.x);
  const ys = drawn.map((p) => p.y);
  const [left, right, top, bottom] = [
    Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys),
  ];
  const height = bottom - top;
  const underline = height < fontSize * 0.6 && right - left > height;
  const home = closest(rows, {
    x: (left + right) / 2,
    // A line goes below what it marks
    y: (top + bottom) / 2 - (underline ? fontSize * 0.5 : 0),
  });
  const homeHeight = fontSize * (home.chordY === null ? 1.6 : 3.2);

  const stretches: { row: SheetRow; points: Point[] }[] = [];
  if (height <= homeHeight * 1.4) {
    // Around a word, or under it: all of it goes wherever that line goes
    stretches.push({ row: home, points: drawn });
  } else {
    // Over several lines, like a bracket: each part goes with the line beside it
    for (const point of fillGaps(drawn, fontSize / 2)) {
      const last = stretches[stretches.length - 1];
      const row = closest(rows, point);
      if (last && (row === last.row || awayFrom(row, point) > awayFrom(last.row, point) - fontSize * 0.3)) {
        last.points.push(point);
      } else stretches.push({ row, points: [point] });
    }
  }

  const marks = new Map(markableLines(lines).map((mark) => [mark.index, mark]));
  return stretches.flatMap(({ row, points }): StrokeRun[] => {
    const mark = marks.get(row.index);
    if (!mark) return [];
    // Over several lines its shape matters more than the words: every row starts at the left
    const margin = stretches.length > 1;
    const zero = margin ? row.textLeft : row.start;
    const relative = points.map((p) => ({
      x: (p.x - zero) / fontSize,
      y: (p.y - row.lyricY) / fontSize,
    }));
    const middle = [...relative].sort((a, b) => a.x - b.x)[Math.floor(relative.length / 2)].x;
    const at = margin ? row.from : Math.min(Math.max(middle, row.from), row.to - 0.1);
    return [
      {
        line: mark.source,
        anchor: mark.anchor,
        at: Math.round(at * 100) / 100,
        points: encode(simplify(relative, 0.03)),
        ...(margin && { margin }),
      },
    ];
  });
}

/* ---- From the song to this screen ---- */

/** A stroke that reaches this far into a row, in letter sizes, marks something there. */
const MARKS_ROW = 1.2;
/** Parts of a stroke this many rows apart are no longer one line. */
const MAX_JUMP = 3;

const rowAt = (rows: SheetRow[], x: number) => {
  const after = rows.findIndex((row) => x < row.from);
  return after === -1 ? rows[rows.length - 1] : rows[Math.max(0, after - 1)];
};

function placeRun(run: StrokeRun, rows: SheetRow[], fontSize: number) {
  const own = rowAt(rows, run.at);
  const points = decode(run.points);
  const put = (row: SheetRow, { x, y }: Point) => ({
    row,
    point: { x: (run.margin ? row.textLeft : row.start) + x * fontSize, y: row.lyricY + y * fontSize },
  });
  if (run.margin || rows.length === 1) return points.map((p) => put(own, p));
  // An underline that no longer fits goes on in the next row. The edge of a circle doesn't: it
  // stays around its word
  const reach = new Map<SheetRow, [number, number]>();
  const cut = fillGaps(points, 0.5);
  for (const { x } of cut) {
    const row = rowAt(rows, x);
    const [min, max] = reach.get(row) ?? [x, x];
    reach.set(row, [Math.min(min, x), Math.max(max, x)]);
  }
  return cut.map((p) => {
    const row = rowAt(rows, p.x);
    const [min, max] = reach.get(row)!;
    return put(max - min >= MARKS_ROW ? row : own, p);
  });
}

/** The lines to draw for a stroke, in pixels of the sheet. Empty when its part is not in view. */
export function placeStroke(
  stroke: Stroke,
  find: (run: StrokeRun) => number[],
  rows: SheetRow[],
  fontSize: number,
  width: number
): Point[][] {
  if (!stroke.runs.length) return [];
  const byLine = new Map<number, SheetRow[]>();
  for (const row of rows) byLine.set(row.index, [...(byLine.get(row.index) ?? []), row]);
  const order = new Map(rows.map((row, i) => [row, i]));
  const home = stroke.runs.reduce((a, b) => (b.points.length > a.points.length ? b : a));

  return find(home).flatMap((homeIndex) => {
    const paths: Point[][] = [];
    let last: SheetRow | null = null;
    for (const run of stroke.runs) {
      const index = find(run).reduce<number | null>(
        (best, i) =>
          best === null || Math.abs(i - homeIndex) < Math.abs(best - homeIndex) ? i : best,
        null
      );
      const lineRows = index === null ? undefined : byLine.get(index);
      const expected = Math.abs(run.line - home.line) + 6;
      if (index === null || !lineRows || Math.abs(index - homeIndex) > expected) {
        last = null;
        continue;
      }
      let sameRun = false;
      for (const { row, point } of placeRun(run, lineRows, fontSize)) {
        const joins: boolean =
          last !== null &&
          (row === last ||
            (!sameRun &&
              row.left === last.left &&
              Math.abs(order.get(row)! - order.get(last)!) <= MAX_JUMP));
        if (!joins) paths.push([]);
        // What was drawn beside the words of a wide screen stays in view in a narrow one
        paths[paths.length - 1].push({ x: Math.max(-8, Math.min(width + 8, point.x)), y: point.y });
        last = row;
        sameRun = true;
      }
    }
    return paths;
  });
}

const round = (n: number) => Math.round(n * 10) / 10;

/** A soft curve through the points, for the `d` of an SVG path. */
export function toPath(points: Point[]): string {
  const [first, ...rest] = points;
  if (!first) return '';
  const start = `M${round(first.x)} ${round(first.y)}`;
  if (!rest.length) return `${start}l0.01 0`;
  let d = start;
  for (let i = 0; i < rest.length - 1; i++) {
    const [a, b] = [rest[i], rest[i + 1]];
    d += `Q${round(a.x)} ${round(a.y)} ${round((a.x + b.x) / 2)} ${round((a.y + b.y) / 2)}`;
  }
  const end = rest[rest.length - 1];
  return `${d}L${round(end.x)} ${round(end.y)}`;
}

export function touches(paths: Point[][], point: Point, reach: number): boolean {
  return paths.some((path) =>
    path.some((p, i) => toSegment(point, path[i - 1] ?? p, p) <= reach)
  );
}

/* ---- Changes made on this device ---- */

/** What was drawn and erased here, apart from what is saved: another device may draw as well. */
export interface DrawingEdits {
  added: Stroke[];
  removed: string[];
}

export const NO_EDITS: DrawingEdits = { added: [], removed: [] };

export const addStroke = (edits: DrawingEdits, stroke: Stroke): DrawingEdits => ({
  added: [...edits.added.filter((s) => s.id !== stroke.id), stroke],
  removed: edits.removed.filter((id) => id !== stroke.id),
});

export const removeStroke = (edits: DrawingEdits, { id }: Stroke): DrawingEdits => ({
  added: edits.added.filter((s) => s.id !== id),
  removed: [...edits.removed.filter((other) => other !== id), id],
});

export function withEdits(saved: Stroke[], { added, removed }: DrawingEdits): Stroke[] {
  const here = new Set(saved.map((s) => s.id));
  return [...saved, ...added.filter((s) => !here.has(s.id))].filter((s) => !removed.includes(s.id));
}
