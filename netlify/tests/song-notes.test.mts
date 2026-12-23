import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  analyzeSong,
  cleanPastedChordSheet,
  insertNote,
  parseAndTransposeLyrics,
  replaceNote,
  splitNoteChords,
  transposeNoteText,
} from '../../src/lib/chords.ts';

const LYRICS = '[Verso]\nG        D\nCuán grande es\n[Coro]\nC   G\nCanta mi alma';
const joined = (text: string, semitones: number, key: string) =>
  parseAndTransposeLyrics(text, semitones, key)
    .map((line) => line.text)
    .join('\n');

test('a note is placed above the chosen line and is not a lyric, a chord or a section', () => {
  const text = insertNote(LYRICS, 3, { text: 'Hacer arreglo A-B-C', fixed: false });
  const lines = parseAndTransposeLyrics(text, 0, 'G');
  assert.equal(lines[3].type, 'note');
  assert.equal(lines[3].note?.text, 'Hacer arreglo A-B-C');
  assert.equal(lines[4].text, '[Coro]');
  assert.deepEqual(analyzeSong(text), analyzeSong(LYRICS));
});

test('the chords of a note follow the key, and it is still a note when the key is saved', () => {
  const text = insertNote(LYRICS, 3, { text: 'Hacer arreglo A-B-C', fixed: false });
  const saved = joined(text, 2, 'A');
  assert.match(saved, /\{nota: Hacer arreglo B-C#-D\}/);
  assert.equal(joined(saved, -2, 'G'), text);
});

test('a fixed note keeps its letters in every key', () => {
  const text = insertNote(LYRICS, 0, { text: 'Partes A-B-C', fixed: true });
  assert.match(joined(text, 2, 'A'), /^\{nota fija: Partes A-B-C\}\n/);
});

test('words that look like a chord are not transposed', () => {
  assert.equal(transposeNoteText('A la cuenta de 3, entra E/G# y Am', 2), 'A la cuenta de 3, entra F#/A# y Bm');
  assert.equal(transposeNoteText('Solo batería (4 compases)', 5), 'Solo batería (4 compases)');
  assert.deepEqual(
    splitNoteChords('Subir C - D7 | G').filter((p) => p.chord).map((p) => p.text),
    ['C', 'D7', 'G']
  );
});

test('a note can be changed or removed without touching the rest', () => {
  const text = insertNote(LYRICS, 3, { text: 'Uno', fixed: false });
  assert.equal(replaceNote(text, 3, { text: 'Dos\ntres', fixed: false }), text.replace('Uno', 'Dos tres'));
  assert.equal(replaceNote(text, 3, null), LYRICS);
  // Somebody else changed the song: that line is not a note any more
  assert.equal(replaceNote(LYRICS, 3, null), LYRICS);
});

test('notes survive cleaning the format, also with chords in brackets', () => {
  const text = '{nota: Arreglo [A] y [B]}\n[G]Cuán grande [D]es';
  const { cleaned } = cleanPastedChordSheet(text);
  assert.ok(cleaned.startsWith('{nota: Arreglo [A] y [B]}\nG'));
  const lines = parseAndTransposeLyrics(text, 0);
  assert.deepEqual(lines.map((l) => [l.type, l.source]), [['note', 0], ['chord', 1], ['lyric', 1]]);
});
