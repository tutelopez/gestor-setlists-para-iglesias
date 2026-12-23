import assert from 'node:assert/strict';
import { test } from 'node:test';
import { extractLink, parseReferenceAudio } from '../../src/lib/audio.ts';
import { parseAndTransposeLyrics } from '../../src/lib/chords.ts';
import { anchorOf, END_OF_SONG, withPersonalNotes } from '../../src/lib/personalNotes.ts';
import { applySongOrder, describeOrder, splitSongParts, withOrder } from '../../src/lib/songOrder.ts';
import type { PersonalNote } from '../../src/types.ts';

const SONG = [
  '[Intro]', 'G D', '',
  '[Verso 1]', 'G        D', 'Cuán grande es', '',
  '{nota: Suave}', '[Coro]', 'C   G', 'Canta mi alma', '',
  '[Puente]', 'Em', 'Santo', '',
  '[Coro]',
].join('\n');
const parse = (text = SONG, semitones = 0, key = 'G') => parseAndTransposeLyrics(text, semitones, key);
const texts = (order?: string[], text = SONG) => applySongOrder(parse(text), order).map((l) => l.text);

test('a song is split at its titles, and an empty repeated title is the same part', () => {
  const { parts, written } = splitSongParts(parse());
  assert.deepEqual(parts.map((p) => p.id), ['Intro', 'Verso 1', 'Coro', 'Puente']);
  assert.deepEqual(written, ['Intro', 'Verso 1', 'Coro', 'Puente', 'Coro']);
  assert.equal(parts[2].lines[0].text, '{nota: Suave}');
});

test('two different parts with the same title are told apart, whatever the key', () => {
  const text = `${SONG}\nC G\nCanta otra vez`;
  const ids = (semitones: number, key: string) =>
    splitSongParts(parse(text, semitones, key)).parts.map((p) => p.id);
  assert.deepEqual(ids(0, 'G'), ['Intro', 'Verso 1', 'Coro', 'Puente', 'Coro (2)']);
  assert.deepEqual(ids(3, 'Bb'), ids(0, 'G'));
});

test('the parts follow the order of the service, and those in a row are written once', () => {
  assert.deepEqual(texts(['Coro', 'Coro', 'Verso 1']), [
    '{nota: Suave}', '[Coro] x2', 'C   G', 'Canta mi alma', '',
    '[Verso 1]', 'G        D', 'Cuán grande es',
  ]);
  assert.deepEqual(texts(undefined), parse().map((l) => l.text));
  assert.equal(describeOrder(['Coro', 'Coro', 'Puente', 'Coro']), 'Coro x2, Puente, Coro');
});

test('a part that is not in the song any more is shown as missing', () => {
  assert.deepEqual(texts(['Final']), ['[Final]', '(Esta parte ya no está en la canción)']);
});

test('what comes before the first title can be ordered too', () => {
  const text = 'G D\n[Coro]\nCanta';
  assert.deepEqual(splitSongParts(parse(text)).written, ['Inicio', 'Coro']);
  assert.deepEqual(texts(['Coro', 'Inicio', 'Inicio'], text), ['[Coro]', 'Canta', '', '[Inicio] x2', 'G D']);
});

test('an entry without an order does not keep the field', () => {
  assert.deepEqual(withOrder({ songId: 'a', key: 'G', order: ['Coro'] }), { songId: 'a', key: 'G' });
});

const note = (line: number, patch: Partial<PersonalNote> = {}): PersonalNote => ({
  id: `n${line}`, text: 'Aquí entro', fixed: false, key: 'G', line, anchor: anchorOf(parse(), line), ...patch,
});
const after = (text: string, notes: PersonalNote[], semitones = 0, key = 'G') => {
  const lines = withPersonalNotes(parse(text, semitones, key), notes, key);
  return notes.map((n) => lines[lines.findIndex((l) => l.personal?.id === n.id) + 1]?.text);
};

test('a personal note is above its line and follows it when the lyrics or the key change', () => {
  assert.deepEqual(after(SONG, [note(4), note(9)]), ['G        D', 'C   G']);
  const changed = `{nota: Nueva}\n\n${SONG}`;
  assert.deepEqual(after(changed, [note(4), note(9), note(1)]), ['G        D', 'C   G', 'G D']);
  const savedInA = parse(SONG, 2, 'A').map((l) => l.text).join('\n');
  assert.deepEqual(after(`x\n${savedInA}`, [note(4)], 0, 'A'), ['A        E']);
});

test('the chords of a personal note follow the key on screen', () => {
  const lines = withPersonalNotes(parse(SONG, 2, 'A'), [note(4, { text: 'Riff G-D' })], 'A');
  assert.equal(lines.find((l) => l.personal)?.text, 'Riff A-E');
});

test('a personal note is never lost', () => {
  const count = (text: string, n: PersonalNote) =>
    withPersonalNotes(parse(text), [n], 'G').filter((l) => l.personal).length;
  assert.equal(count('Otra letra', note(9)), 1);
  assert.equal(count('', note(9)), 1);
  const last = withPersonalNotes(parse(), [note(END_OF_SONG, { anchor: '' })], 'G').at(-1);
  assert.ok(last?.personal);
});

test('personal notes do not change the parts, and those of a repeated part are kept', () => {
  const text = `${SONG}\nC   G\nCanta mi alma`;
  const mine = note(18, { anchor: 'Canta mi alma' });
  const lines = withPersonalNotes(parse(text), [mine], 'G');
  assert.deepEqual(splitSongParts(lines).written, splitSongParts(parse(SONG)).written.map((id, i) => (i === 4 ? 'Coro (2)' : id)));
  const plain = text.replace('{nota: Suave}\n', '');
  const repeated = withPersonalNotes(parse(plain), [{ ...mine, line: 16 }], 'G');
  assert.deepEqual(applySongOrder(repeated, ['Coro']).map((l) => l.text), ['[Coro]', 'Aquí entro', 'C   G', 'Canta mi alma']);
});

test('only web links are used as reference audio, and a search is not a version', () => {
  assert.equal(parseReferenceAudio('javascript:alert(1)'), null);
  assert.equal(parseReferenceAudio(''), null);
  assert.equal(parseReferenceAudio('https://youtu.be/abc')?.site, 'YouTube');
  assert.equal(parseReferenceAudio('https://www.youtube.com/results?search_query=a')?.isSearch, true);
  assert.equal(extractLink('Escucha esto https://open.spotify.com/track/1?si=2'), 'https://open.spotify.com/track/1?si=2');
  assert.equal(extractLink('youtu.be/abc'), 'https://youtu.be/abc');
  assert.equal(extractLink('hola'), null);
});
