import assert from 'node:assert/strict';
import { test } from 'node:test';
import { splitPair } from '../../src/lib/chordPairs.ts';
import { clampSize, findFit, MIN_SIZE } from '../../src/lib/sheetFit.ts';

const cut = (chords: string, lyric: string) => {
  const pieces = splitPair(chords, lyric);
  assert.equal(pieces.map((p) => p.chords).join(''), chords);
  assert.equal(pieces.map((p) => p.lyric).join(''), lyric);
  return pieces.map((p) => [p.chords, p.lyric]);
};

test('a chord goes with the word under it', () => {
  assert.deepEqual(cut('G      D', 'Cuán grande es'), [
    ['G    ', 'Cuán '],
    ['  D', 'grande '],
    ['', 'es'],
  ]);
});

test('a chord over two words keeps them together', () => {
  assert.deepEqual(cut('  Dmaj7/F#', 'Yo te alabo'), [['  Dmaj7/F#', 'Yo te alabo']]);
});

test('chords before and after the lyric can wrap too', () => {
  assert.deepEqual(cut('G    D  Em  C', '     Amén'), [
    ['G    ', '     '],
    ['D  Em  ', 'Amén'],
    ['C', ''],
  ]);
  assert.deepEqual(cut('', ''), [['', '']]);
});

test('an indented lyric starts with its spaces', () => {
  assert.deepEqual(cut('    G', '    Santo Dios'), [
    ['    G', '    Santo '],
    ['', 'Dios'],
  ]);
});

/** A song of `lines` lines, each as wide as `chars` letters. */
const song = (width: number, height: number, lines: number, chars: number) => (size: number, columns: number) => {
  const rows = Math.ceil((chars * size * 0.6) / (width / columns));
  return Math.ceil((lines * rows) / columns) * size * 1.25 <= height;
};

test('the whole song fits with the largest letters possible', () => {
  const fits = song(1000, 600, 40, 40);
  const found = findFit(1000, fits);
  assert.equal(found.fits, true);
  assert.equal(fits(found.size, found.columns), true);
  for (let columns = 1; columns <= 4; columns++) assert.equal(fits(found.size + 0.5, columns), false);
});

test('a short song uses one column and does not grow without end', () => {
  assert.deepEqual(findFit(1000, song(1000, 600, 4, 20)), { size: 32, columns: 1, fits: true });
});

test('a song that cannot fit says so, at the smallest size', () => {
  const found = findFit(360, song(360, 300, 200, 40));
  assert.equal(found.fits, false);
  assert.equal(found.size, MIN_SIZE);
});

test('the size by hand has limits', () => {
  assert.equal(clampSize(2), MIN_SIZE);
  assert.equal(clampSize(500), 48);
});
