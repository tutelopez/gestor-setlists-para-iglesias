import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  formatPastDate,
  pastServices,
  playedSongs,
  searchHistory,
} from '../../src/lib/history.ts';

const now = new Date(2026, 11, 23, 12, 0);
const songs: any[] = [
  { id: 'a', title: 'Océanos', artist: 'Hillsong' },
  { id: 'b', title: 'Digno', artist: 'Marcos Brunet' },
];
const service = (id: string, date: string, items: any[], groupId = 'g', time = '10:00'): any => ({
  id,
  date,
  time,
  groupId,
  items,
});
const services = [
  service('old', '2026-12-13', [{ songId: 'a', key: 'D', leadVocal: 'Camila' }]),
  service('next', '2026-12-27', [{ songId: 'a', key: 'D' }]),
  service('last', '2026-12-20', [
    { songId: 'gone', key: 'C' },
    { songId: 'b', key: 'G' },
    { songId: 'a', key: 'E', leadVocal: 'Juli' },
  ]),
  service('other', '2026-12-21', [{ songId: 'a', key: 'D' }], 'h'),
];

test('the last service comes first, without the next ones or another group', () => {
  assert.deepEqual(
    pastServices(services, 'g', now).map((s) => s.id),
    ['last', 'old']
  );
});

test("today's service enters the history once it is over", () => {
  const today = [service('today', '2026-12-23', [], 'g', '10:00')];
  assert.equal(pastServices(today, 'g', now).length, 0);
  assert.equal(pastServices(today, 'g', new Date(2026, 11, 23, 13, 30)).length, 1);
});

test('a deleted song is left out and the others keep their place in the setlist', () => {
  assert.deepEqual(
    playedSongs(services[2], songs).map((p) => [p.song.id, p.item.key, p.index]),
    [
      ['b', 'G', 1],
      ['a', 'E', 2],
    ]
  );
});

test('searching finds every time a song was played, and by who sang it', () => {
  const past = pastServices(services, 'g', now);
  const found = (q: string) =>
    searchHistory(past, songs, q).map((r) => [r.service.id, ...r.played.map((p) => p.song.id)]);
  assert.deepEqual(found('oceanos'), [
    ['last', 'a'],
    ['old', 'a'],
  ]);
  assert.deepEqual(found('camila'), [['old', 'a']]);
  assert.deepEqual(found('nada'), []);
  assert.equal(found('').length, 2);
});

test('the year is shown only when it is not this one', () => {
  assert.equal(formatPastDate('2026-12-20', now), 'Domingo, 20 de diciembre');
  assert.equal(formatPastDate('2025-12-21', now), 'Domingo, 21 de diciembre de 2025');
});
