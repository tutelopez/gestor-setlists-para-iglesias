import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseAndTransposeLyrics, type ParsedLine } from '../../src/lib/chords.ts';
import {
  guidesOf,
  indexOfPlace,
  isDirecting,
  keyToFollow,
  liveSections,
  placeOf,
  sectionAt,
  TOP,
} from '../../src/lib/live.ts';
import { withPersonalNotes } from '../../src/lib/personalNotes.ts';
import { applySongOrder } from '../../src/lib/songOrder.ts';
import type { LiveSession } from '../../src/types.ts';

const SONG = `[Verso 1]
C       G
Grande es tu amor
Am      F
Nunca me dejó

[Coro]
F     G
Santo, santo

[Puente]
Am    F
Te alabaré`;

const sheet = (semitones = 0) => parseAndTransposeLyrics(SONG, semitones, 'D');
const at = (lines: ParsedLine[], text: string, from = 0) =>
  lines.findIndex((line, i) => i >= from && line.text.includes(text));
const session = (over: Partial<LiveSession> = {}): LiveSession => ({
  groupId: 'g',
  active: true,
  leaderUid: 'u1',
  leaderName: 'Líder',
  songId: 's1',
  songKey: 'G',
  songIndex: 0,
  updatedAt: '2026-12-27T13:00:00.000Z',
  ...over,
});

test('a place is the same line for someone with personal notes and in another key', () => {
  const mine = sheet();
  const theirs = withPersonalNotes(
    sheet(2),
    [{ id: 'n', text: 'Suave', fixed: true, key: 'D', line: 6, anchor: '[Coro]' }],
    'D'
  );
  const index = indexOfPlace(theirs, placeOf(mine, at(mine, 'Santo')))!;
  assert.equal(theirs[index].text, 'Santo, santo');
  assert.notEqual(index, at(mine, 'Santo'));
  const title = indexOfPlace(theirs, placeOf(mine, at(mine, '[Coro]')))!;
  assert.equal(theirs[title].text, '[Coro]');
});

test('the second chorus of the service is not taken for the first one', () => {
  const lines = applySongOrder(sheet(), ['Coro', 'Verso 1', 'Coro', 'Puente']);
  const second = at(lines, 'Santo', at(lines, 'Santo') + 1);
  const place = placeOf(lines, second);
  assert.equal(place.nth, 1);
  assert.equal(indexOfPlace(lines, place), second);
  // Someone who sees the song as it is written has only one
  const written = sheet();
  assert.equal(indexOfPlace(written, place), at(written, 'Santo'));
});

test('the top stays the top, and a line this device does not have moves nothing', () => {
  assert.deepEqual(placeOf(sheet(), -1), TOP);
  assert.equal(indexOfPlace(sheet(), TOP), -1);
  assert.equal(indexOfPlace(sheet(), { line: 400, nth: 0 }), null);
});

test('the parts are listed as they are played, with what comes before the first title', () => {
  const lines = parseAndTransposeLyrics(`G C\n\n${SONG}`, 0, 'C');
  const sections = liveSections(lines);
  assert.deepEqual(sections.map((s) => s.label), ['Inicio', 'Verso 1', 'Coro', 'Puente']);
  assert.equal(sectionAt(sections, -1), 0);
  assert.equal(sectionAt(sections, at(lines, 'Santo')), 2);
  assert.deepEqual(liveSections(parseAndTransposeLyrics('Sin partes', 0, 'C')), []);
});

test('only leaders and the multimedia role can direct, each in their own session', () => {
  assert.deepEqual(guidesOf({ role: 'musician', instrument: 'Piano' }), []);
  assert.deepEqual(guidesOf({ role: 'musician', instrument: 'Bajo, Sonidista / Multimedia' }), ['media']);
  assert.deepEqual(guidesOf({ role: 'admin', instrument: 'Sonidista / Multimedia' }), ['leader', 'media']);
  assert.deepEqual(guidesOf(null), []);
});

test('the same person in another device follows instead of directing', () => {
  assert.equal(isDirecting(session({ device: 'tablet' }), 'u1', 'tablet'), true);
  assert.equal(isDirecting(session({ device: 'tablet' }), 'u1', 'phone'), false);
  assert.equal(isDirecting(session(), 'u1', 'phone'), true);
  assert.equal(isDirecting(session({ device: 'tablet' }), 'u2', 'tablet'), false);
  assert.equal(isDirecting(session({ active: false }), 'u1', 'phone'), false);
});

test("following multimedia, the key is the leader's if both are in the same song", () => {
  const media = session({ leaderUid: 'u2', songKey: 'C' });
  assert.equal(keyToFollow({ leader: session(), media }, 'media'), 'G');
  assert.equal(keyToFollow({ leader: session({ songId: 's2' }), media }, 'media'), 'C');
  assert.equal(keyToFollow({ leader: session({ active: false }), media }, 'media'), 'C');
  assert.equal(keyToFollow({ leader: session(), media }, 'leader'), 'G');
});
