import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  analyzeSong,
  cleanPastedChordSheet,
  isChordLine,
  isChordToken,
  parseAndTransposeLyrics,
  transposeChord,
} from '../../src/lib/chords.ts';

const types = (text: string) => parseAndTransposeLyrics(text, 0).map((line) => line.type);
const SHEET = [
  '    F',
  'Él vio mi condición',
  'F                   Am',
  'Real sacerdocio escogido por Él',
  '        C          G',
  'Me hizo uno de su pueblo',
  '',
  'Coro',
  'F             C',
  'Admirable consejero,',
];

test('characters that nobody sees do not hide the chords, the sections or the blank lines', () => {
  const expected = types(SHEET.join('\n'));
  for (const hidden of ['\u200b', '\u200e', '\u2060', '\u00ad', '\ufeff', '\u0000', '\ufe0f']) {
    const code = hidden.codePointAt(0)!.toString(16);
    const after = SHEET.map((line) => line + hidden).join('\n');
    const before = SHEET.map((line) => hidden + line).join('\n');
    assert.deepEqual(types(after), expected, `U+${code} after`);
    assert.deepEqual(types(before), expected, `U+${code} before`);
    assert.equal(
      parseAndTransposeLyrics(before, 0).map((line) => line.text).join('\n'),
      SHEET.join('\n'),
      `U+${code} moves the chords`
    );
    assert.deepEqual(analyzeSong(after), analyzeSong(SHEET.join('\n')));
    assert.equal(cleanPastedChordSheet(after).cleaned, SHEET.join('\n').trim());
  }
});

test('an emoji made of several characters stays whole', () => {
  const family = '{nota: 👨‍👩‍👧 y ❤️}';
  assert.equal(parseAndTransposeLyrics(family, 0)[0].text, family);
});

test('the usual ways to write a chord are recognized', () => {
  const chords =
    'C Am F#m7 Bb Dsus4 Csus Cadd9 Cmaj7 G/B C7M CM7 Bm7b5 Bm7(b5) Bm7(5-) C° Cº7 Bdim7 Bø C+ C6/9 ' +
    'C7/9 C7(9) C7#9 C7b9 A7/4 CmMaj7 C7sus4 C9/E C7/9/E Am(9) (F) F, Gm7(11)/Bb';
  for (const chord of chords.split(' ')) assert.ok(isChordToken(chord), chord);
  assert.deepEqual(types('F♯m   B♭'), ['chord']);
});

test('words are not chords', () => {
  for (const word of 'Dios Amor Cada Eso El Fe Gloria Bueno Admirable Ag Coro Es De Dame Fa Abba'.split(' '))
    assert.ok(!isChordToken(word), word);
  for (const line of ['A Dios', 'A ti la gloria', 'E - ternamente', 'x2', '| - |', 'Aleluya x2'])
    assert.ok(!isChordLine(line), line);
});

test('bars, dashes and repeats between the chords do not hide them', () => {
  const up = (text: string) => parseAndTransposeLyrics(text, 2, 'D')[0];
  assert.deepEqual([up('| C | G |').type, up('| C | G |').text], ['chord', '| D | A |']);
  assert.equal(up('C - G - Am  x2').text, 'D - A - Bm  x2');
  assert.equal(up('C-G-Am').text, 'D-A-Bm');
  assert.deepEqual(analyzeSong('C-G-Am  | F |').chords, ['C', 'G', 'Am', 'F']);
});

test('the whole chord follows the key, with its bass', () => {
  assert.equal(transposeChord('C7/9/E', 2), 'D7/9/F#');
  assert.equal(transposeChord('C6/9', 2), 'D6/9');
  assert.equal(transposeChord('Bm7(b5)/F', 1), 'Cm7(b5)/F#');
  assert.equal(transposeChord('(G/B)', 2), '(A/C#)');
});

test('the chords written next to the name of the part follow the key', () => {
  const [line] = parseAndTransposeLyrics('Intro: Am F G Em G', 2, 'Bm');
  assert.deepEqual([line.type, line.text], ['chord', 'Intro: Bm G A F#m A']);
  assert.deepEqual(types('Intro:\nFinal\nFinal: Cristo vive\nPuente 2:'), [
    'section',
    'section',
    'lyric',
    'section',
  ]);
});
