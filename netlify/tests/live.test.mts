import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LIVE_SESSION_MAX_IDLE_MS, liveSessionRemainingMs } from '../../src/lib/live.ts';

const start = Date.parse('2026-12-20T13:00:00.000Z');
const session = {
  groupId: 'g1',
  active: true,
  leaderUid: 'u1',
  leaderName: 'Líder',
  songId: 's1',
  songKey: 'G',
  songIndex: 0,
  updatedAt: new Date(start).toISOString(),
};

test('a live session stays on during the service', () => {
  assert.equal(liveSessionRemainingMs(session, start), LIVE_SESSION_MAX_IDLE_MS);
  assert.ok(liveSessionRemainingMs(session, start + 2 * 60 * 60 * 1000) > 0);
});

test('a live session left on by mistake expires', () => {
  assert.equal(liveSessionRemainingMs(session, start + LIVE_SESSION_MAX_IDLE_MS), 0);
});

test('a stopped, missing or malformed session is not live', () => {
  assert.equal(liveSessionRemainingMs({ ...session, active: false }, start), 0);
  assert.equal(liveSessionRemainingMs(null, start), 0);
  assert.equal(liveSessionRemainingMs({ ...session, updatedAt: '' }, start), 0);
});
