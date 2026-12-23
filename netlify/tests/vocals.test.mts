import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildServiceItem,
  cleanVocalists,
  matchUsersByName,
  splitPeople,
  warmupRecipients,
  withLeadVocal,
} from '../../src/lib/vocals.ts';

const song: any = {
  id: 's1',
  originalKey: 'E',
  vocalists: [
    { name: 'Fede', key: 'D' },
    { name: 'Juli', key: 'C' },
  ],
};

test('a song added to a service takes the usual lead and their key', () => {
  assert.deepEqual(buildServiceItem(song), { songId: 's1', key: 'D', leadVocal: 'Fede' });
});

test('the lead voice of the day wins when they sing the song', () => {
  assert.deepEqual(buildServiceItem(song, 'juli'), { songId: 's1', key: 'C', leadVocal: 'Juli' });
  assert.equal(buildServiceItem(song, 'Camila').leadVocal, 'Fede');
});

test('a song without singers keeps its original key', () => {
  assert.deepEqual(buildServiceItem({ ...song, vocalists: undefined }), { songId: 's1', key: 'E' });
});

test('changing the lead moves the key, and an unknown singer keeps it', () => {
  const item = { songId: 's1', key: 'D', leadVocal: 'Fede', notes: 'Cierre' };
  assert.deepEqual(withLeadVocal(item, song, 'Juli'), { ...item, key: 'C', leadVocal: 'Juli' });
  assert.equal(withLeadVocal(item, song, 'Camila').key, 'D');
  assert.equal('leadVocal' in withLeadVocal(item, song, ''), false);
});

test('repeated and empty singers are dropped', () => {
  const list = [
    { name: ' Fede ', key: 'D' },
    { name: '', key: 'G' },
    { name: 'fedé', key: 'A' },
  ];
  assert.deepEqual(cleanVocalists(list), [{ name: 'Fede', key: 'D' }]);
});

test('crew text is split into people', () => {
  assert.deepEqual(splitPeople('Juli y Fede, Camila'), ['Juli', 'Fede', 'Camila']);
  assert.deepEqual(splitPeople('—'), []);
});

const users = [
  { uid: 'ana', displayName: 'Ana Ruiz', instrument: 'Voz de apoyo' },
  { uid: 'susana', displayName: 'Susana Gil', instrument: 'Voz principal' },
  { uid: 'julieta', displayName: 'Julieta Paz', instrument: 'Voz principal' },
  { uid: 'fedeG', displayName: 'Federico Gómez', instrument: 'Piano' },
  { uid: 'fedeL', displayName: 'Federico López', instrument: 'Bajo' },
];
const uids = (list: { uid: string }[]) => list.map((u) => u.uid).sort();

test('names match accounts by full name, first name or short form', () => {
  assert.deepEqual(uids(matchUsersByName('Ana', users)), ['ana']);
  assert.deepEqual(uids(matchUsersByName('Juli', users)), ['julieta']);
  assert.deepEqual(uids(matchUsersByName('Fede Gomez', users)), ['fedeG']);
  assert.deepEqual(uids(matchUsersByName('Camila', users)), []);
});

test('warm-up goes to the voices and leads of the service, except who declined', () => {
  const service = {
    crew: { 'Voz principal': 'Juli', 'Voz de apoyo': 'Ana', Piano: 'Susana' },
    crewConfirmations: { 'Voz principal': 'declined' },
    leadVocals: ['Juli', 'Federico López'],
  };
  assert.deepEqual(uids(warmupRecipients(service, users)), ['ana', 'fedeL']);
});

test('warm-up falls back to all registered voices when no singer is named', () => {
  const service = { crew: { 'Voz principal': '—' }, leadVocals: [] };
  assert.deepEqual(uids(warmupRecipients(service, users)), ['ana', 'julieta', 'susana']);
});
