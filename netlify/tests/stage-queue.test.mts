import assert from 'node:assert/strict';
import { test } from 'node:test';
import { currentQueue } from '../../src/lib/stageQueue.ts';

const items = (...ids: string[]) => ids.map((songId) => ({ songId, key: 'C' }));
const place = (saved: string[], songId: string, index: number) => {
  const queue = { serviceId: 's', items: items('a', 'b', 'c'), index };
  const now = currentQueue(queue, songId, [{ id: 's', items: items(...saved) }]);
  return [now?.items.map((i) => i.songId).join(''), now?.index];
};

test('a song added during the service shows up in the open setlist', () => {
  assert.deepEqual(place(['a', 'b', 'c', 'd'], 'c', 2), ['abcd', 2]);
});

test('the place follows the open song when the setlist changes around it', () => {
  assert.deepEqual(place(['b', 'c'], 'c', 2), ['bc', 1]);
  assert.deepEqual(place(['c', 'x', 'a', 'c'], 'c', 2), ['cxac', 3]);
});

test('if the open song was removed, the setlist it was opened from stays', () => {
  assert.deepEqual(place(['a', 'b'], 'c', 2), ['abc', 2]);
});

test('without a saved service the queue is the one it was opened with', () => {
  const queue = { items: items('a'), index: 0 };
  assert.equal(currentQueue(queue, 'a', []), queue);
  assert.equal(currentQueue(null, 'a', []), null);
});
