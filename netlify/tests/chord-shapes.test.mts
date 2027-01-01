import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chordsOf, isChordToken, parseAndTransposeLyrics } from '../../src/lib/chords.ts';
import {
  barreOf,
  chordNotes,
  guitarShape,
  OPEN_STRINGS,
  pianoKeys,
  readChord,
} from '../../src/lib/chordShapes.ts';

const notes = (name: string) => chordNotes(readChord(name)!).join(' ');
const frets = (name: string) =>
  guitarShape(readChord(name)!)!.map((f) => (f < 0 ? 'x' : f)).join(' ');

test('the notes of each kind of chord, with their right names', () => {
  const expected: Record<string, string> = {
    C: 'C E G', D: 'D F# A', Bb: 'Bb D F', 'F#m': 'F# A C#', Ebm: 'Eb Gb Bb',
    Cmin: 'C Eb G', CM: 'C E G', Cmaj: 'C E G', C5: 'C G', Caug: 'C E G#', 'C+': 'C E G#',
    G7: 'G B D F', Gm7: 'G Bb D F', Cmaj7: 'C E G B', C7M: 'C E G B', 'C7+': 'C E G B',
    CM7: 'C E G B', CmM7: 'C Eb G B', Cmmaj7: 'C Eb G B',
    Bdim: 'B D F', 'B°': 'B D F', Bdim7: 'B D F Ab', 'B7°': 'B D F Ab',
    'Bm7(b5)': 'B D F A', Bm7b5: 'B D F A', 'Bø': 'B D F A',
    Dsus4: 'D G A', Dsus: 'D G A', D4: 'D G A', Dsus2: 'D E A', D2: 'D E A',
    D7sus4: 'D G A C', 'D7(4)': 'D G A C', 'A7/4': 'A D E G',
    Gadd9: 'G B D A', 'G(9)': 'G B D A', 'Am(9)': 'A C E B', G9: 'G B D F A',
    'G7(9)': 'G B D F A', Em9: 'E G B D F#', 'C6/9': 'C E G A D', C6: 'C E G A', Am6: 'A C E F#',
    'C7#9': 'C E G Bb D#', 'E7(b9)': 'E G# B D F', 'C7(#11)': 'C E G Bb F#', C13: 'C E G Bb D A',
    Cmaj9: 'C E G B D', 'C7M(9)': 'C E G B D', 'C5+': 'C E G#',
  };
  for (const [name, want] of Object.entries(expected)) assert.equal(notes(name), want, name);
  assert.equal(readChord('Hola'), null);
});

test('the positions that everyone knows', () => {
  assert.equal(frets('G'), '3 2 0 0 0 3');
  assert.equal(frets('F'), '1 3 3 2 1 1');
  assert.equal(frets('Bm'), 'x 2 4 4 3 2');
  assert.equal(frets('F#m'), '2 4 4 2 2 2');
  assert.equal(frets('Db'), frets('C#'));
  assert.equal(frets('D/F#'), '2 x 0 2 3 2');
  assert.deepEqual(barreOf(guitarShape(readChord('F')!)!), { fret: 1, from: 0, to: 5 });
  assert.equal(barreOf(guitarShape(readChord('G')!)!), null);
});

const ROOTS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const KINDS = [
  '', 'm', '7', 'm7', '7M', 'mM7', '5', '6', 'm6', 'sus2', 'sus4', '7sus4', 'add9', 'm(9)', '9',
  'm9', 'maj9', 'dim', 'dim7', 'm7(b5)', 'aug', '7(b9)', '7#9', '6/9', '11', '13', '7(#11)', '7(#5)',
];

function check(name: string) {
  const chord = readChord(name);
  assert.ok(chord, name);
  const shape = guitarShape(chord);
  assert.ok(shape, `${name} has no position`);
  const sounding = shape.flatMap((f, i) => (f < 0 ? [] : [OPEN_STRINGS[i] + f]));
  const root = pianoKeys({ ...chord, bass: undefined })[0].key;
  const allowed = new Map(chord.tones.map((t) => [(root + t.semitones) % 12, t.optional]));
  const bass = chord.bass ? pianoKeys(chord)[0].key % 12 : root % 12;
  assert.equal(Math.min(...sounding) % 12, bass, `${name}: the lowest note`);
  for (const p of sounding) assert.ok(allowed.has(p % 12) || p % 12 === bass, `${name}: extra note`);
  for (const [p, optional] of allowed) {
    assert.ok(optional || sounding.some((s) => s % 12 === p), `${name}: missing note`);
  }
  const fretted = shape.filter((f) => f > 0);
  assert.ok(Math.max(...fretted) - Math.min(...fretted) <= 3, `${name}: too wide`);
  const barre = barreOf(shape);
  const fingers = barre ? 1 + fretted.filter((f) => f > barre.fret).length : fretted.length;
  assert.ok(fingers <= 4, `${name}: ${fingers} fingers`);
}

test('every position sounds its chord and a hand can play it', () => {
  for (const root of ROOTS) for (const kind of KINDS) check(root + kind);
});

test('with another bass, that is the lowest note', () => {
  for (const root of ROOTS) {
    for (const kind of ['', 'm', '7', 'm7']) {
      for (const bass of ROOTS) if (bass !== root) check(`${root}${kind}/${bass}`);
    }
  }
});

test('on the piano the bass goes to the left of the chord', () => {
  const keys = pianoKeys(readChord('D/F#')!);
  assert.deepEqual(keys.map((k) => k.name), ['F#', 'D', 'F#', 'A']);
  assert.ok(keys[0].isBass && keys.slice(1).every((k) => !k.isBass && k.key > keys[0].key));
});

test('the chords of a sheet, in the key on screen', () => {
  const lines = parseAndTransposeLyrics('[Coro]\nG  (Em7)  C-D/F#\nSanto\nG Bm7(b5)\n', 2, 'A');
  const chords = chordsOf(lines);
  assert.deepEqual(chords, ['A', 'F#m7', 'D', 'E/G#', 'C#m7(b5)']);
  assert.ok(chords.every((c) => isChordToken(c) && readChord(c)));
});
