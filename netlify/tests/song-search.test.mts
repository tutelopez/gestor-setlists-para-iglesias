import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { cleanPastedChordSheet, latinToLetterChords } from '../../src/lib/chords.ts';
import {
  chordSites,
  findLyrics,
  mergeResults,
  readPastedSheet,
  searchSongs,
} from '../../src/lib/songSearch.ts';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});
const answer = (byHost: Record<string, unknown>) => {
  globalThis.fetch = (async (url: string) => {
    const body = byHost[new URL(url).hostname];
    if (body === undefined) throw new TypeError('Failed to fetch');
    return new Response(JSON.stringify(body));
  }) as typeof fetch;
};
const track = (trackName: string, artistName: string) => ({ trackName, artistName });
const words = (trackName: string, artistName: string, plainLyrics = 'letra') => ({
  id: 1,
  trackName,
  artistName,
  plainLyrics,
});

test('the versions of a song are one row, and it gets the lyrics of the same artist only', () => {
  const songs = mergeResults(
    [
      track('Vale La Pena', 'Living & Casa Sounds'),
      track('Vale La Pena (En Vivo)', 'Living'),
      track('Vale La Pena', 'Banda El Recodo'),
    ],
    [words('Vale la pena', 'LIVING'), words('Vale la pena', 'Serko', 'otra')]
  );
  assert.deepEqual(songs, [
    { title: 'Vale La Pena', artist: 'Living & Casa Sounds', lyrics: 'letra' },
    { title: 'Vale La Pena', artist: 'Banda El Recodo' },
    { title: 'Vale la pena', artist: 'Serko', lyrics: 'otra' },
  ]);
});

test('one catalog is enough, and with none the search fails', async () => {
  answer({ 'itunes.apple.com': { results: [track('Vale La Pena', 'Living')] } });
  assert.deepEqual(await searchSongs('vale'), [{ title: 'Vale La Pena', artist: 'Living' }]);
  answer({});
  await assert.rejects(searchSongs('vale'));
});

test('a song without lyrics does not take those of another artist', async () => {
  answer({ 'lrclib.net': [words('Vale la pena', 'Serko')] });
  assert.equal(await findLyrics({ title: 'Vale La Pena', artist: 'Living' }), '');
  answer({ 'lrclib.net': [words('Vale la pena', 'Serko'), words('Vale la pena', 'Living', 'sí')] });
  assert.equal(await findLyrics({ title: 'Vale La Pena (Live)', artist: 'Living' }), 'sí');
});

test('the chords of La Cuerda become letters, each above its syllable', () => {
  assert.equal(
    latinToLetterChords('SOL          MIm\nMi vida es para ti'),
    'G            Em\nMi vida es para ti'
  );
  assert.equal(latinToLetterChords('DO  LA7  RE/FA#  do/sim/lam'), 'C   A7   D/F#    C Bm Am');
});

test('lyrics are not taken for chords', () => {
  for (const line of ['Si La Mi', 'SI TU VAS', 'La gloria es de Dios', 'A SOLAS CON DIOS']) {
    assert.equal(latinToLetterChords(line), line);
  }
});

test('a pasted sheet brings its key: the written one, or the one its chords suggest', () => {
  assert.equal(readPastedSheet('Tono: LAm\nSOL   DO\nhola mundo')?.key, 'Am');
  assert.equal(readPastedSheet('Tonalidad: G\nC   D\nhola mundo')?.key, 'G');
  assert.equal(readPastedSheet('SOL  DO  RE  SOL\nhola mundo')?.key, 'G');
  assert.equal(readPastedSheet('solo la letra\nsin nada más'), null);
  assert.equal(cleanPastedChordSheet('Tom: F#m\nA  E').detectedKey, 'F#m');
});

test('Cifra Club is searched by title and main artist, La Cuerda by title only', () => {
  const [cifra, cuerda] = chordSites('Vale la pena (En Vivo)', 'Living & Casa Sounds');
  assert.match(cifra.href, /q=Vale%20la%20pena%20Living$/);
  assert.match(cuerda.href, /exp=Vale%20la%20pena$/);
});
