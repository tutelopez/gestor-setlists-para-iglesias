import assert from 'node:assert/strict';
import { test } from 'node:test';
import clock from '../functions/clock.mts';
import { msToNextBeat, offsetFrom } from '../../src/lib/sharedClock.ts';

test('the fastest answer decides the difference with the server', () => {
  const samples = [
    { sentAt: 1000, receivedAt: 1600, serverTime: 6500 },
    { sentAt: 2000, receivedAt: 2040, serverTime: 7020 },
    { sentAt: 3000, receivedAt: 3300, serverTime: 8010 },
  ];
  assert.equal(offsetFrom(samples), 5000);
});

test('without a good answer the device keeps the time it had', () => {
  assert.equal(offsetFrom([]), null);
  assert.equal(offsetFrom([{ sentAt: 0, receivedAt: 3000, serverTime: 9000 }]), null);
});

test('two devices that open the song at different moments beat at the same time', () => {
  const interval = 60000 / 118;
  const start = Date.UTC(2026, 11, 27, 13);
  const nextBeat = (now: number) => now + msToNextBeat(now, interval, false);
  const first = nextBeat(start + 10);
  const later = nextBeat(start + 7777);
  const beats = (later - first) / interval;
  assert.ok(Math.abs(beats - Math.round(beats)) < 0.001);
});

test('a timer that fires a moment early does not beat twice', () => {
  assert.equal(msToNextBeat(999, 500, true), 501);
  assert.equal(msToNextBeat(1001, 500, true), 499);
  assert.equal(msToNextBeat(999, 500, false), 1);
});

test('the server tells its time to any page, and only when asked to read', async () => {
  const before = Date.now();
  const res = clock(new Request('https://x/.netlify/functions/clock'));
  const time = Number(await res.text());
  assert.ok(time >= before && time <= Date.now());
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), '*');
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
  assert.equal(clock(new Request('https://x/', { method: 'POST' })).status, 405);
});
