import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findLyric, pendingReasons, withoutMark } from '../../src/lib/repertoire.ts';

const song = (title: string, lyricsChords = 'Letra'): any => ({ title, lyricsChords });

test('a song is pending while its title is marked, or without lyrics', () => {
  assert.deepEqual(pendingReasons(song('Venció (incompleto)')), ['incomplete']);
  assert.deepEqual(pendingReasons(song('El Goliat (revisar)')), ['review']);
  assert.deepEqual(pendingReasons(song('Abba (incompleto, revisar)')), ['incomplete', 'review']);
  assert.deepEqual(pendingReasons(song('Socorro (Revisar) ')), ['review']);
  assert.deepEqual(pendingReasons(song('Sin letra', ' ')), ['incomplete']);
  assert.deepEqual(pendingReasons(song('Way Maker (Aquí Estás)')), []);
});

test('taking the mark off leaves the rest of the title', () => {
  assert.equal(withoutMark('Libre Soy (Donde Está) (incompleto, revisar)'), 'Libre Soy (Donde Está)');
  assert.equal(withoutMark('Way Maker (Aquí Estás)'), 'Way Maker (Aquí Estás)');
});

test('the words of a song are found without accents, commas or hidden characters', () => {
  const s = song(
    'Agua',
    '[Coro]\n\u200b  Am      F\n\u200b//Yo quiero nadar, en tu\n   G\nrío.//\n{nota: entra el bajo}\nSan[G]to, santo'
  );
  assert.equal(findLyric(s, 'quiero nadar en'), 'Yo quiero nadar, en tu');
  assert.equal(findLyric(s, 'nadar en tu RIO'), 'Yo quiero nadar, en tu'); // Goes on in the next line
  assert.equal(findLyric(s, 'río'), 'río.');
  assert.equal(findLyric(s, 'santo santo'), 'Santo, santo');
  for (const none of ['', 'yo', 'uiero', 'bajo', 'coro', 'Am F']) {
    assert.equal(findLyric(s, none), undefined, none);
  }
});
