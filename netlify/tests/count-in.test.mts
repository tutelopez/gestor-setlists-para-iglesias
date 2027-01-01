import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countInBeats } from '../../src/lib/countIn.ts';
import { msToNextBeat } from '../../src/lib/sharedClock.ts';
import { midiToHz, toneOfKey } from '../../src/lib/sound.ts';

test('the count falls on the beats of the metronome, and the song on the next one', () => {
  for (const bpm of [40, 72, 97, 124, 220]) {
    const interval = 60000 / bpm;
    const now = 1_830_000_000_123;
    const beats = countInBeats(now, interval, 4);
    assert.equal(beats.length, 4);
    assert.ok(beats[0] - now >= 250 && beats[0] - now <= 250 + interval);
    const start = beats[3] + interval;
    const fromLast = msToNextBeat(beats[3] + 5, interval, true) + beats[3] + 5;
    assert.ok(Math.abs(fromLast - start) < 1, `${bpm} BPM`);
  }
});

test('two devices that open it at different moments count on the same beats', () => {
  const interval = 60000 / 72;
  const a = countInBeats(1_830_000_000_000, interval, 4)[0];
  const b = countInBeats(1_830_000_004_321, interval, 4)[0];
  const apart = (b - a) / interval;
  assert.ok(Math.abs(apart - Math.round(apart)) < 1e-3);
});

test('the tone is the first note of the key, where everyone can sing it', () => {
  assert.equal(toneOfKey('A'), 57);
  assert.equal(toneOfKey('C'), 60);
  assert.equal(toneOfKey('F#m'), toneOfKey('Gb'));
  assert.equal(toneOfKey('Cb'), toneOfKey('B'));
  assert.equal(toneOfKey(''), null);
  assert.equal(midiToHz(toneOfKey('A')!), 220);
});
