import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { countChange, withFinalSong, withSkipped } from '../../src/lib/closing.ts';
import { playedSongs } from '../../src/lib/history.ts';
import { canReopen, isServiceOver, isUnderway } from '../../src/lib/service.ts';
import type { LiveSession } from '../../src/types.ts';
import { closeForgottenServices } from '../lib/close-services.mts';

const at = (h: number, m = 0, day = 27) => new Date(2026, 11, day, h, m);
const service = (over = {}): any => ({
  id: 'svc',
  groupId: 'g',
  date: '2026-12-27',
  time: '10:00',
  updatedAt: 'x',
  items: [
    { songId: 'a', key: 'C' },
    { songId: 'b', key: 'D' },
  ],
  ...over,
});
const live = (updated: Date, over: Partial<LiveSession> = {}) => ({
  leader: null,
  media: { groupId: 'g', active: true, serviceId: 'svc', updatedAt: updated.toISOString(), ...over } as LiveSession,
});

test('a service closes by itself three hours after it starts', () => {
  assert.equal(isServiceOver(service(), at(13, 0)), false);
  assert.equal(isServiceOver(service(), at(13, 1)), true);
});

test('it waits for an hour without changes while someone directs live, leader or multimedia', () => {
  assert.equal(isServiceOver(service(), at(13, 40), live(at(12, 45))), false);
  assert.equal(isServiceOver(service(), at(13, 46), live(at(12, 45))), true);
  assert.equal(isServiceOver(service(), at(13, 1), live(at(12, 45), { active: false })), true);
  assert.equal(isServiceOver(service(), at(13, 1), live(at(12, 45), { serviceId: 'other' })), true);
  assert.equal(isServiceOver(service(), at(13, 1), live(at(12, 45), { groupId: 'h' })), true);
});

test('a leader can close it earlier, and reopen it that day', () => {
  const closed = service({ finishedAt: at(12).toISOString() });
  assert.equal(isUnderway(service(), at(12)), true);
  assert.equal(isUnderway(closed, at(12)), false);
  assert.equal(canReopen(closed, at(12)), true);
  assert.equal(canReopen(closed, at(12, 0, 28)), false);
  const reopened = service({ reopenedAt: at(15).toISOString() });
  assert.equal(isServiceOver(reopened, at(15, 30)), false);
  assert.equal(isServiceOver(reopened, at(16, 1)), true);
});

test('songs are counted once, also after reopening and closing again', () => {
  const { items } = service();
  assert.deepEqual(countChange([...items, items[0]]).added, ['a', 'b']);
  const second = countChange(withSkipped(items, [1]), ['a', 'b']);
  assert.deepEqual([second.added, second.removed, second.played], [[], ['b'], ['a']]);
  assert.deepEqual(countChange(withSkipped(withSkipped(items, [1]), [])).played, ['a', 'b']);
});

test('the final song goes last, and a change of mind replaces it', () => {
  const one = withFinalSong(service().items, { songId: 'c', key: 'E' }, true);
  assert.deepEqual(one.map((i) => i.songId), ['a', 'b', 'c']);
  assert.deepEqual(
    withFinalSong(one, { songId: 'd', key: 'E' }, true).map((i) => i.songId),
    ['a', 'b', 'd']
  );
  assert.equal(withFinalSong(one, { songId: 'd', key: 'E' }, false).length, 4);
});

test('the history leaves out the songs that were not played', () => {
  const songs: any[] = [{ id: 'a' }, { id: 'b' }];
  const items = withSkipped(service().items, [0]);
  assert.deepEqual(playedSongs({ items }, songs).map((p) => [p.song.id, p.index]), [['b', 1]]);
});

// --- The scheduler ---
const enc = (v: any): any => {
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(enc) } };
  return { mapValue: { fields: fields(v) } };
};
const fields = (o: object) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)]));
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

async function runScheduler(plan: any, now: Date, sessions: any[] = []) {
  const commits: any[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (url.endsWith(':commit')) {
      commits.push(JSON.parse(String(init?.body)).writes);
      return Response.json({});
    }
    if (url.endsWith('/songs/a')) return Response.json({ fields: fields({ id: 'a' }) });
    if (url.includes('/songs')) return new Response(null, { status: 404 });
    return Response.json({ documents: sessions.map((d) => ({ fields: fields(d) })) });
  }) as typeof fetch;
  await closeForgottenServices(
    'p',
    't',
    [{ name: 'svc-doc', updateTime: 'T', fields: fields(plan) }],
    () => at(10).getTime(),
    now.getTime()
  );
  return commits;
}

test('the scheduler closes a forgotten service and counts the songs that still exist', async () => {
  const [writes] = await runScheduler(service(), at(13, 5));
  assert.equal(writes.length, 2);
  assert.deepEqual(writes[0].currentDocument, { updateTime: 'T' });
  assert.ok(writes[0].update.fields.finishedAt.stringValue);
  assert.match(writes[1].update.name, /songs\/a$/);
  assert.equal(writes[1].updateTransforms[0].increment.integerValue, '1');
});

test('the scheduler leaves alone what is closed, under way, still live or old', async () => {
  const session = live(at(12, 45)).media;
  assert.equal((await runScheduler(service(), at(12, 59))).length, 0);
  assert.equal((await runScheduler(service({ finishedAt: 'x' }), at(13, 5))).length, 0);
  assert.equal((await runScheduler(service(), at(13, 5), [session])).length, 0);
  assert.equal((await runScheduler(service(), at(11, 0, 28))).length, 0);
  const [writes] = await runScheduler(service(), at(13, 50), [session]);
  assert.deepEqual(
    writes.flatMap((w: any) => (w.delete ? [w.delete.split('/').pop()] : [])),
    ['g', 'g_media']
  );
});
