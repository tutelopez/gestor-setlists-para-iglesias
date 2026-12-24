import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { liveSessionFromRest, startLiveCheck } from '../../src/lib/liveCheck.ts';
import type { LiveSession } from '../../src/types.ts';

const session = (songId: string, second: number): LiveSession => ({
  groupId: 'g1',
  active: true,
  leaderUid: 'u1',
  leaderName: 'Líder',
  songId,
  songKey: 'G',
  songIndex: 0,
  updatedAt: new Date(Date.UTC(2026, 11, 27, 13, 0, second)).toISOString(),
});

let visibility = 'visible';
let onVisibility: (() => void) | undefined;

async function pass(ms: number) {
  for (let left = ms; left > 0; left -= 1000) {
    mock.timers.tick(Math.min(1000, left));
    for (let i = 0; i < 5; i++) await Promise.resolve();
  }
}

beforeEach(() => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  visibility = 'visible';
  Object.assign(globalThis, {
    window: globalThis,
    document: {
      get visibilityState() {
        return visibility;
      },
      addEventListener: (_: string, fn: () => void) => (onVisibility = fn),
      removeEventListener: () => (onVisibility = undefined),
    },
  });
});
afterEach(() => mock.timers.reset());

function start(server: { now: LiveSession }, listener: { now: LiveSession }) {
  const seen = { reads: 0, newer: [] as string[], stuck: 0 };
  const stop = startLiveCheck({
    read: async () => {
      seen.reads++;
      return server.now;
    },
    fromListener: () => listener.now,
    onNewer: (s) => seen.newer.push(s.songId),
    onListenerStuck: () => seen.stuck++,
  });
  return { seen, stop };
}

test('a change that the listener misses arrives in a few seconds, and the listener restarts', async () => {
  const server = { now: session('a', 0) };
  const listener = { now: session('a', 0) };
  const { seen, stop } = start(server, listener);
  await pass(5000);
  assert.deepEqual(seen.newer, []);
  server.now = session('b', 10);
  await pass(4000);
  assert.deepEqual(seen.newer, ['b']);
  await pass(3000);
  assert.equal(seen.stuck, 1);
  stop();
});

test('a listener that is only a moment late is left alone', async () => {
  const server = { now: session('b', 10) };
  const listener = { now: session('a', 0) };
  const { seen, stop } = start(server, listener);
  await pass(4000);
  listener.now = server.now;
  await pass(10_000);
  assert.deepEqual(seen.newer, ['b']);
  assert.equal(seen.stuck, 0);
  stop();
});

test('it never goes back to an older session', async () => {
  const { seen, stop } = start({ now: session('a', 0) }, { now: session('b', 10) });
  await pass(30_000);
  assert.deepEqual(seen.newer, []);
  stop();
});

test('it asks less after a minute, nothing in the background, and often after a return', async () => {
  const same = { now: session('a', 0) };
  const { seen, stop } = start(same, same);
  await pass(60_000);
  assert.equal(seen.reads, 15);
  await pass(60_000);
  assert.equal(seen.reads, 18);
  visibility = 'hidden';
  onVisibility?.();
  await pass(60_000);
  assert.equal(seen.reads, 18);
  visibility = 'visible';
  onVisibility?.();
  await pass(12_000);
  assert.equal(seen.reads, 21);
  stop();
  await pass(60_000);
  assert.equal(seen.reads, 21);
});

test('the session read by request is the same as the one from the listener', () => {
  assert.deepEqual(
    liveSessionFromRest({
      groupId: { stringValue: 'g1' },
      active: { booleanValue: true },
      leaderUid: { stringValue: 'u1' },
      leaderName: { stringValue: 'Líder' },
      songId: { stringValue: 'a' },
      songKey: { stringValue: 'G' },
      songIndex: { integerValue: '0' },
      updatedAt: { stringValue: session('a', 0).updatedAt },
    }),
    session('a', 0)
  );
});
