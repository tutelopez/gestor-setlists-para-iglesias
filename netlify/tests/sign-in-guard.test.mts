import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  afterFailure,
  afterSignUp,
  emailWait,
  NO_ATTEMPTS,
  signInWait,
  signUpWait,
  waitLabel,
} from '../../src/lib/signInGuard.ts';

const NOW = 1_800_000_000_000;
const MINUTE = 60_000;
const failed = (times: number) => {
  let state = NO_ATTEMPTS;
  for (let i = 0; i < times; i++) state = afterFailure(state, NOW);
  return state;
};

test('a few wrong passwords cost nothing; after that the wait doubles up to 15 minutes', () => {
  assert.equal(signInWait(NO_ATTEMPTS, NOW), 0);
  assert.equal(signInWait(failed(4), NOW), 0);
  assert.equal(signInWait(failed(5), NOW), MINUTE / 2);
  assert.equal(signInWait(failed(6), NOW), MINUTE);
  assert.equal(signInWait(failed(40), NOW), 15 * MINUTE);
  assert.equal(signInWait(failed(5), NOW + MINUTE), 0);
});

test('failures from more than an hour ago are forgotten', () => {
  assert.equal(afterFailure(failed(9), NOW + 61 * MINUTE).failures, 1);
});

test('five accounts per hour from one device', () => {
  let state = NO_ATTEMPTS;
  for (let i = 0; i < 5; i++) {
    assert.equal(signUpWait(state, NOW + i), 0);
    state = afterSignUp(state, NOW + i);
  }
  assert.equal(signUpWait(state, NOW + 10 * MINUTE), 50 * MINUTE);
  assert.equal(signUpWait(state, NOW + 61 * MINUTE), 0);
});

test('one email per minute', () => {
  assert.equal(emailWait(NO_ATTEMPTS, NOW), 0);
  assert.equal(emailWait({ ...NO_ATTEMPTS, lastEmail: NOW }, NOW + 20_000), 40_000);
});

test('waits are said in words', () => {
  assert.equal(waitLabel(29_100), '30 segundos');
  assert.equal(waitLabel(60_000), '1 minuto');
  assert.equal(waitLabel(61_000), '2 minutos');
});
