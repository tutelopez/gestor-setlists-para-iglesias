import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildServiceItem,
  cleanVocalists,
  joinTags,
  leadsToReplace,
  matchUsersByName,
  MAX_TAGS,
  songsByLead,
  splitPeople,
  warmupRecipients,
  withLeadVocal,
} from '../../src/lib/vocals.ts';
import { suggestRestedSongs } from '../../src/lib/suggestions.ts';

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

test('a voice that declines frees its songs, offering only who can sing them', () => {
  const other: any = { id: 's2', title: 'Otra', originalKey: 'G', vocalists: [{ name: 'Juli', key: 'G' }] };
  const service: any = {
    items: [
      { songId: 's1', key: 'D', leadVocal: 'Fede' },
      { songId: 's2', key: 'G', leadVocal: 'Juli' },
    ],
    crew: { 'Voz principal': 'Federico', 'Voz de apoyo': 'Juli' },
    crewConfirmations: { 'Voz principal': 'declined' },
  };
  const found = leadsToReplace(service, [song, other]);
  assert.deepEqual(found.map((f) => [f.index, f.leadVocal, f.options]), [
    [0, 'Fede', [{ name: 'Juli', key: 'C' }]],
  ]);
  service.crewConfirmations['Voz de apoyo'] = 'declined';
  assert.deepEqual(leadsToReplace(service, [song, other]).map((f) => f.options), [[], []]);
  service.crewConfirmations = {};
  assert.deepEqual(leadsToReplace(service, [song, other]), []);
});

test('each singer gets their own songs and keys', () => {
  const songs: any[] = [{ id: 's1', title: 'Te doy gloria' }, { id: 's2', title: 'Digno' }];
  const items = [
    { songId: 's1', key: 'C', leadVocal: 'Juli' },
    { songId: 's2', key: 'G', leadVocal: 'Juli y Ana' },
  ];
  assert.deepEqual(Object.fromEntries(songsByLead(items, songs, users)), {
    julieta: ['Te doy gloria (C)', 'Digno (G)'],
    ana: ['Digno (G)'],
  });
});

test('suggestions bring back rested songs of a theme, longest rest first', () => {
  const s = (id: string, lastPlayedAt?: string, tags = ['Adoración']): any => ({ id, title: id, lastPlayedAt, tags });
  const songs = [
    s('recent', '2026-12-20'),
    s('old', '2026-10-04'),
    s('older', '2026-08-02'),
    s('never'),
    s('inPlan'),
    s('otherTheme', undefined, ['Gozo']),
    s('scheduled', '2026-08-02'),
  ];
  const plan = { groupId: 'g', date: '2026-12-27', items: [{ songId: 'inPlan', key: 'C' }] };
  const services = [
    { groupId: 'g', date: '2026-12-13', items: [{ songId: 'scheduled', key: 'C' }] },
    plan,
  ];
  const got = suggestRestedSongs(plan, songs, services, 'adoracion');
  assert.deepEqual(got.map((x) => [x.song.id, x.daysSince]), [
    ['never', null],
    ['older', 147],
    ['old', 84],
  ]);
});

test('las temáticas escritas se suman sin repetir y respetan el máximo', () => {
  assert.deepEqual(joinTags(['Gracias'], 'gracias, Obrar  de Dios,, Adoración'), [
    'Gracias',
    'Obrar de Dios',
    'Adoración',
  ]);
  assert.deepEqual(joinTags(['Gracias'], ''), ['Gracias']);
  assert.equal(joinTags([], Array.from({ length: 20 }, (_, i) => `t${i}`).join(',')).length, MAX_TAGS);
});
