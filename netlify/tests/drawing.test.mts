import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseAndTransposeLyrics, type ParsedLine } from '../../src/lib/chords.ts';
import {
  addStroke, lineFinder, markableLines, NO_EDITS, placeStroke, removeStroke, toRuns, touches, withEdits,
  type Point, type SheetRow,
} from '../../src/lib/drawing.ts';
import { applySongOrder } from '../../src/lib/songOrder.ts';
import type { Stroke } from '../../src/types.ts';

const SONG = `[Verso 1]
G        D
Santo es el Señor
Em       C
Digno de alabar

[Coro]
C   G
Cantaré de tu amor por siempre`;
const parse = (text = SONG, semitones = 0, key = 'G') => parseAndTransposeLyrics(text, semitones, key);

/** A screen where `perRow` letters fit, one line of the song below another. */
function screen(lines: ParsedLine[], fontSize = 20, perRow = 100): SheetRow[] {
  const rows: SheetRow[] = [];
  let y = 0;
  for (const { index } of markableLines(lines)) {
    const chords = lines[index - 1]?.type === 'chord' && lines[index].type === 'lyric';
    const { length } = lines[index].text;
    for (let from = 0; from < length; from += perRow) {
      y += fontSize * (chords ? 3.2 : 1.6);
      rows.push({
        index, from: from * 0.6, to: Math.min(length, from + perRow) * 0.6,
        start: -from * 0.6 * fontSize, textLeft: 0, left: 0, right: 2000,
        lyricY: y - fontSize * 0.8, chordY: chords ? y - fontSize * 2.4 : null,
      });
    }
  }
  return rows;
}
const rowOf = (rows: SheetRow[], lines: ParsedLine[], text: string, nth = 0) =>
  rows.filter((r) => lines[r.index].text.startsWith(text))[nth];
const draw = (points: Point[], lines = parse(), rows = screen(lines), size = 20): Stroke => ({
  id: 's', color: 'red', width: 'thin', runs: toRuns(points, rows, size, lines),
});
const place = (stroke: Stroke, lines: ParsedLine[], rows = screen(lines), size = 20, song = lines) =>
  placeStroke(stroke, lineFinder(song, lines), rows, size, 2000);
const line = (x1: number, x2: number, y: number) =>
  Array.from({ length: 21 }, (_, i) => ({ x: x1 + ((x2 - x1) * i) / 20, y }));
const circle = (x: number, y: number, rx: number, ry: number) =>
  Array.from({ length: 33 }, (_, i) => ({
    x: x + rx * Math.cos((i * Math.PI) / 16), y: y + ry * Math.sin((i * Math.PI) / 16),
  }));
const box = (points: Point[]) => ({
  left: Math.min(...points.map((p) => p.x)), right: Math.max(...points.map((p) => p.x)),
  top: Math.min(...points.map((p) => p.y)), bottom: Math.max(...points.map((p) => p.y)),
});
const near = (a: number, b: number, by = 1) => assert.ok(Math.abs(a - b) <= by, `${a} should be ${b}`);

test('a stroke is drawn again where it was, and grows with the letters', () => {
  const lines = parse();
  const santo = rowOf(screen(lines), lines, 'Santo');
  const stroke = draw(line(0, 60, santo.lyricY + 12));
  assert.equal(stroke.runs.length, 1);
  assert.equal(stroke.runs[0].anchor, 'Santo es el Señor');
  const [same] = place(stroke, lines);
  near(box(same).right, 60);
  near(box(same).top, santo.lyricY + 12);
  const big = screen(lines, 40);
  const [twice] = place(stroke, lines, big, 40);
  near(box(twice).right, 120);
  near(box(twice).top, rowOf(big, lines, 'Santo').lyricY + 24);
});

test('a mark on a chord stays on its line, and not on the one above', () => {
  const lines = parse();
  const digno = rowOf(screen(lines), lines, 'Digno');
  assert.match(draw(circle(10, digno.chordY!, 14, 14)).runs[0].anchor, /^Digno/);
});

test('an underline that no longer fits goes on in the next row, and a circle stays whole', () => {
  const lines = parse();
  const wide = rowOf(screen(lines), lines, 'Cantaré');
  const narrow = screen(lines, 20, 11); // "Cantaré de " + "tu amor por" + " siempre"
  const under = place(draw(line(0, 264, wide.lyricY + 12)), lines, narrow);
  assert.equal(under.length, 2);
  near(box(under[0]).right, 132, 12);
  near(box(under[1]).left, 0, 12);
  near(under[1][0].y - under[0][0].y, 64);
  // "tu" is the first word of its row: the circle reaches a little before it
  const round = place(draw(circle(144, wide.lyricY, 18, 14)), lines, narrow);
  assert.equal(round.length, 1);
  near(box(round[0]).left, -6, 2);
  near(box(round[0]).top, rowOf(narrow, lines, 'Cantaré', 1).lyricY - 14, 2);
});

test('a bracket beside several lines stretches with them', () => {
  const lines = parse();
  const rows = screen(lines);
  const [first, last] = [rowOf(rows, lines, 'Santo'), rowOf(rows, lines, 'Cantaré')];
  const stroke = draw([{ x: -4, y: first.lyricY }, { x: -4, y: last.lyricY }]);
  const narrow = screen(lines, 20, 8);
  const placed = place(stroke, lines, narrow);
  assert.equal(placed.length, 1);
  near(box(placed[0]).top, rowOf(narrow, lines, 'Santo').lyricY);
  near(box(placed[0]).bottom, rowOf(narrow, lines, 'Cantaré').lyricY);
  near(box(placed[0]).right, -4);
});

test('a bar over the first letters of several lines stays straight when they are cut', () => {
  const lines = parse();
  const rows = screen(lines, 20, 11);
  const [first, last] = [rowOf(rows, lines, 'Santo'), rowOf(rows, lines, 'Cantaré', 2)];
  const stroke = draw([{ x: 24, y: first.lyricY }, { x: 24, y: last.lyricY }], lines, rows);
  for (const perRow of [8, 11, 100]) {
    const placed = place(stroke, lines, screen(lines, 20, perRow));
    assert.equal(placed.length, 1);
    near(box(placed[0]).left, 24);
    near(box(placed[0]).right, 24);
  }
});

test('a bracket drawn beside cut lines is where it was', () => {
  const lines = parse();
  const rows = screen(lines, 20, 8);
  const [first, last] = [rowOf(rows, lines, 'Cantaré'), rowOf(rows, lines, 'Cantaré', 3)];
  const placed = place(draw([{ x: -4, y: first.lyricY }, { x: -4, y: last.lyricY }], lines, rows), lines, rows);
  assert.equal(placed.length, 1);
  near(box(placed[0]).top, first.lyricY);
  near(box(placed[0]).bottom, last.lyricY);
  near(box(placed[0]).left, -4);
});

test('a stroke follows its line when the key, the lyrics or the order change', () => {
  const lines = parse();
  const stroke = draw(line(0, 60, rowOf(screen(lines), lines, 'Cantaré').lyricY + 12));
  const isUnder = (now: ParsedLine[], text: string, song = now, times = 1) => {
    const rows = screen(now);
    const paths = place(stroke, now, rows, 20, song);
    assert.equal(paths.length, times);
    paths.forEach((path, i) => near(path[0].y, rowOf(rows, now, text, i).lyricY + 12));
  };
  isUnder(parse(SONG, 3, 'Bb'), 'Cantaré');
  isUnder(parse(`{nota: Nueva}\nOtra línea\n\n${SONG}`), 'Cantaré');
  isUnder(parse(SONG.replace('Cantaré', 'Cantaremos')), 'Cantaremos');
  const song = parse();
  isUnder(applySongOrder(song, ['Coro', 'Verso 1', 'Coro']), 'Cantaré', song, 2);
  assert.deepEqual(place(stroke, applySongOrder(song, ['Verso 1']), undefined, 20, song), []);
  assert.deepEqual(place(stroke, parse('Otra letra\nsin nada igual')), []);
});

test('a stroke on a repeated chorus is seen when the service shows it once', () => {
  const song = parse(`${SONG}\n\n${SONG.slice(SONG.indexOf('[Coro]'))}`);
  const rows = screen(song);
  const stroke = draw(line(0, 60, rowOf(rows, song, 'Cantaré', 1).lyricY + 12), song, rows);
  assert.equal(place(stroke, applySongOrder(song, ['Coro']), undefined, 20, song).length, 1);
  assert.equal(place(stroke, song, rows).length, 1);
});

test('the eraser finds a stroke by any part of it', () => {
  const path = [[{ x: 0, y: 0 }, { x: 100, y: 0 }]];
  assert.ok(touches(path, { x: 50, y: 10 }, 14));
  assert.ok(!touches(path, { x: 50, y: 20 }, 14));
  assert.ok(touches([[{ x: 5, y: 5 }]], { x: 8, y: 8 }, 14));
});

test('what is drawn here is added to what another device saved', () => {
  const stroke = (id: string): Stroke => ({ id, color: 'red', width: 'thin', runs: [] });
  const ids = (strokes: Stroke[]) => strokes.map((s) => s.id);
  let edits = addStroke(removeStroke(NO_EDITS, stroke('a')), stroke('b'));
  assert.deepEqual(ids(withEdits([stroke('a'), stroke('c')], edits)), ['c', 'b']);
  assert.deepEqual(ids(withEdits([stroke('c'), stroke('b')], edits)), ['c', 'b']);
  edits = addStroke(removeStroke(edits, stroke('b')), stroke('a'));
  assert.deepEqual(ids(withEdits([stroke('a'), stroke('c'), stroke('b')], edits)), ['a', 'c']);
});
