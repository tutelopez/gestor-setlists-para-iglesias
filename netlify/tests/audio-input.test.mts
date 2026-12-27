import assert from 'node:assert/strict';
import { test } from 'node:test';
import { audioInputs, describeLevel, findInput, levelPercent } from '../../src/lib/audioInput.ts';

const input = (deviceId: string, label: string) => ({ kind: 'audioinput' as const, deviceId, label });

test('Android: the names of Chrome are translated and the same microphone is offered once', () => {
  const found = audioInputs([
    input('default', 'Default'),
    input('a', 'Speakerphone'),
    input('b', 'Headset earpiece'),
    input('c', 'USB audio'),
    { kind: 'audiooutput', deviceId: 'd', label: 'Speaker' },
  ]);
  assert.deepEqual(found, [
    { id: 'a', name: 'Micrófono del dispositivo' },
    { id: 'c', name: 'Interfaz USB' },
  ]);
});

test('other devices keep their own name, and without permission there is nothing to choose', () => {
  assert.deepEqual(audioInputs([input('x', 'Scarlett Solo'), input('communications', 'Otro')]), [
    { id: 'x', name: 'Scarlett Solo' },
  ]);
  assert.deepEqual(audioInputs([input('', '')]), []);
});

test('the saved input is found by its id, or by its name if the id changed', () => {
  const inputs = [
    { id: '1', name: 'iPhone' },
    { id: '2', name: 'Scarlett' },
  ];
  assert.equal(findInput(inputs, { id: '2', name: 'Otro nombre' })?.id, '2');
  assert.equal(findInput(inputs, { id: '9', name: 'Scarlett' })?.id, '2');
  assert.equal(findInput(inputs, { id: '9', name: 'Desconectada' }), null);
  assert.equal(findInput(inputs, null), null);
});

test('the meter tells silence, sound and too much sound apart', () => {
  assert.equal(levelPercent(0), 0);
  assert.equal(levelPercent(1), 100);
  assert.equal(describeLevel(0.001), 'none');
  assert.equal(describeLevel(0.2), 'good');
  assert.equal(describeLevel(1), 'loud');
});
