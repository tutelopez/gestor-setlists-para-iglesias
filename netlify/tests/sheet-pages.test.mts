import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { recoveredSong } from '../../src/lib/backups.ts';
import {
  fitWithin,
  isPdf,
  MAX_PAGE_BYTES,
  MAX_SHEET_PAGES,
  pagesForComingServices,
} from '../../src/lib/sheetPages.ts';
import type { ServicePlan, Song } from '../../src/types.ts';

const song = (id: string, sheetPages?: string[]) => ({ id, title: id, sheetPages }) as Song;
const service = (date: string, songIds: string[], more: Partial<ServicePlan> = {}) =>
  ({ id: date, groupId: 'g1', date, items: songIds.map((songId) => ({ songId, key: 'C' })), ...more }) as ServicePlan;

test('a page keeps its proportions, and a small one is not enlarged', () => {
  assert.deepEqual(fitWithin(3000, 4000, 1600), { width: 1200, height: 1600 });
  assert.deepEqual(fitWithin(800, 600, 1600), { width: 800, height: 600 });
});

test('a PDF is known by its type or, when the device gives none, by its name', () => {
  assert.ok(isPdf({ name: 'hoja', type: 'application/pdf' }));
  assert.ok(isPdf({ name: 'Hoja.PDF', type: '' }));
  assert.ok(!isPdf({ name: 'hoja.jpg', type: 'image/jpeg' }));
});

test('only the pages of the coming services of the person are kept ahead', () => {
  const songs = [song('a', ['a1', 'a2']), song('b', ['b1']), song('c'), song('d', ['d1']), song('e', ['e1'])];
  const services = [
    service('2027-01-03', ['a', 'c']),
    service('2027-01-10', ['a']),
    service('2026-12-27', ['b']),
    service('2027-02-07', ['b']),
    service('2027-01-03', ['d'], { groupId: 'otro' }),
    service('2027-01-01', ['d'], { finishedAt: '2027-01-01T20:00:00Z' }),
    service('2026-12-31', ['e'], { endDate: '2027-01-02' }),
  ];
  assert.deepEqual(pagesForComingServices(services, songs, ['g1'], '2027-01-01'), ['a1', 'a2', 'e1']);
});

test('recovering a song brings back the pages of a deleted one, and not ones removed since', () => {
  assert.deepEqual(recoveredSong(song('a', ['a1']), undefined, 'u').sheetPages, ['a1']);
  assert.deepEqual(recoveredSong(song('a', ['a1', 'a2']), song('a', ['a2']), 'u').sheetPages, ['a2']);
  assert.equal(recoveredSong(song('a', ['a1']), song('a'), 'u').sheetPages, undefined);
});

test('what the app saves is within what firestore.rules accepts', () => {
  const rules = readFileSync('firestore.rules', 'utf8');
  assert.ok(MAX_PAGE_BYTES <= Number(rules.match(/image\.size\(\) <= (\d+)/)![1]));
  assert.ok(MAX_SHEET_PAGES <= Number(rules.match(/'sheetPages', (\d+)\)/)![1]));
});
