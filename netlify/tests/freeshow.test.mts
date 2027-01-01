import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildFreeShowProject, freeShowFileName } from '../../src/lib/freeshow.ts';

const song = (id: string, lyricsChords: string, extra = {}): any => ({
  id, title: id, artist: 'Marcos Witt', originalKey: 'G', lyricsChords, ...extra,
});
const service = (...items: any[]) => ({
  id: 'grupo/2027-01-03',
  title: 'Culto Dominical',
  date: '2027-01-03',
  items: items.map((item) => ({ key: 'G', ...item })),
});
const textOf = (slide: any) => slide.items[0].lines.map((l: any) => l.text[0].value);
/** Every slide as it is projected: each group followed by the rest of its slides. */
const projected = (show: any, layout = 'layout-1') =>
  show.layouts[layout].slides.flatMap(({ id }: any) =>
    [id, ...(show.slides[id].children || [])].map((s) => textOf(show.slides[s]))
  );

const FULL = [
  '[Intro]', 'G D', '',
  '[Verso 1]', 'G        D', 'Cuán   grande es', '{nota: Suave}', '[G]Canta [D]alma', '(x2)', '',
  '[Coro]', 'C', 'Santo', '',
  '[Espontáneo]', 'Aleluya', '',
  '[Coro]',
].join('\n');

test('only what is sung is projected, without chords, notes or instrumental parts', () => {
  const { file } = buildFreeShowProject(service({ songId: 'a' }), [song('a', FULL)], 5);
  const show = file.shows['ipc-a'];
  assert.deepEqual(projected(show), [
    ['Cuán grande es', 'Canta alma'], ['Santo'], ['Aleluya'], ['Santo'],
  ]);
  assert.deepEqual(
    Object.values(show.slides).map((s) => [s.group, s.globalGroup]),
    [['verse', 'verse'], ['chorus', 'chorus'], ['Espontáneo', undefined]]
  );
});

test('the parts follow the order of the service, also when a song is sung twice', () => {
  const { file } = buildFreeShowProject(
    service(
      { songId: 'a', order: ['Coro', 'Coro', 'Verso 1', 'Ya no está'] },
      { songId: 'b' },
      { songId: 'a', order: ['Coro'] },
      { songId: 'a', order: ['Coro'] },
      { songId: 'borrada' }
    ),
    [song('a', FULL), song('b', '[Coro]\nGloria')]
  );
  assert.deepEqual(projected(file.shows['ipc-a']), [
    ['Santo'], ['Santo'], ['Cuán grande es', 'Canta alma'],
  ]);
  assert.deepEqual(projected(file.shows['ipc-a'], 'layout-2'), [['Santo']]);
  assert.deepEqual(
    file.project.shows.map((s) => [s.id, s.layout]),
    [['ipc-a', 'layout-1'], ['ipc-b', 'layout-1'], ['ipc-a', 'layout-2'], ['ipc-a', 'layout-2']]
  );
});

test('a long part takes several even slides of the same group', () => {
  const { file } = buildFreeShowProject(service({ songId: 'a' }), [
    song('a', '[Verso]\n1a\n2b\n3c\n4d\n5e\n6f\n\n7g\n8h'),
  ]);
  const show = file.shows['ipc-a'];
  assert.equal(show.layouts['layout-1'].slides.length, 1);
  assert.deepEqual(projected(show), [['1a', '2b', '3c'], ['4d', '5e', '6f'], ['7g', '8h']]);
  assert.equal(show.slides['slide-2'].group, null);
});

test('without titles each stanza is a verse, and a blank after every line separates nothing', () => {
  const { file } = buildFreeShowProject(service({ songId: 'a' }, { songId: 'b' }), [
    song('a', 'Uno\nDos\n\nTres\nCuatro'),
    song('b', 'Uno\n\nDos\n\nTres'),
  ]);
  assert.equal(file.shows['ipc-a'].layouts['layout-1'].slides.length, 2);
  assert.deepEqual(projected(file.shows['ipc-b']), [['Uno', 'Dos', 'Tres']]);
});

test('a song without lyrics keeps its place and is reported', () => {
  const { file, withoutLyrics } = buildFreeShowProject(service({ songId: 'a' }), [
    song('a', 'G D C', { title: 'Digno (incompleto, revisar)', artist: 'Desconocido' }),
  ]);
  assert.deepEqual(withoutLyrics, ['Digno']);
  assert.equal(file.project.shows.length, 1);
  assert.deepEqual(file.shows['ipc-a'].meta, { title: 'Digno', key: 'G' });
});

test('sending a setlist again keeps its ids, so FreeShow updates it', () => {
  const build = (now: number) => buildFreeShowProject(service({ songId: 'a' }), [song('a', FULL)], now).file;
  assert.equal(build(1).project.id, 'ipc-grupo-2027-01-03');
  assert.equal(build(1).project.id, build(2).project.id);
  assert.deepEqual(build(1).shows['ipc-a'].layouts, build(2).shows['ipc-a'].layouts);
});

test('the file name is valid on Windows and has the extension FreeShow looks for', () => {
  assert.equal(
    freeShowFileName({ title: 'Vigilia: 20/21 hs', date: '2027-01-03' }),
    '2027-01-03 Vigilia 2021 hs.project'
  );
});
