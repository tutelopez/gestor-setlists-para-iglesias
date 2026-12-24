import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deviceRecordId, outdatedRecords } from '../../src/lib/pushDevices.ts';

const phone = 'token-of-the-phone:APA91b/with/slashes';
const tablet = 'token-of-the-tablet:APA91b';

test('each device of a person has its own record, always the same one', async () => {
  const id = await deviceRecordId('ana', phone);
  assert.equal(await deviceRecordId('ana', phone), id);
  assert.notEqual(await deviceRecordId('ana', tablet), id);
  assert.notEqual(await deviceRecordId('juli', phone), id);
  assert.notEqual(id, 'ana_web');
});

test('a record id is valid for Firestore and does not show the token', async () => {
  const id = await deviceRecordId('u'.repeat(128 - 40), phone);
  assert.match(id, /^[\w-]+$/);
  assert.ok(id.length <= 160);
});

test('the single record from before is replaced when it belongs to this device', () => {
  const mine = [{ id: 'ana_web', token: phone }, { id: 'ana_1', token: phone }];
  assert.deepEqual(outdatedRecords(mine, { id: 'ana_1', token: phone }, null), ['ana_web']);
});

test('the single record from before stays when it belongs to another device', () => {
  const mine = [{ id: 'ana_web', token: phone }, { id: 'ana_2', token: tablet }];
  assert.deepEqual(outdatedRecords(mine, { id: 'ana_2', token: tablet }, null), []);
});

test('when a device gets a new token, its previous record goes away', () => {
  const mine = [
    { id: 'ana_old', token: 'previous' },
    { id: 'ana_new', token: phone },
    { id: 'ana_2', token: tablet },
  ];
  const now = { id: 'ana_new', token: phone };
  assert.deepEqual(outdatedRecords(mine, now, 'ana_old'), ['ana_old']);
  // On a shared tablet the previous record may be someone else's
  assert.deepEqual(outdatedRecords(mine, now, 'juli_old'), []);
});
