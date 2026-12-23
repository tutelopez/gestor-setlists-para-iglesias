import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  assignedDuring,
  formatRange,
  keepAnswers,
  unavailableFor,
  unavailableNamed,
  unavailableRoles,
} from '../../src/lib/unavailability.ts';

const user = (uid: string, displayName: string, groupIds = ['g'], status = 'approved'): any => ({
  uid,
  displayName,
  groupIds,
  status,
});
const team = [
  user('a', 'Ana Ruiz'),
  user('b', 'Ana Paz'),
  user('d', 'Daniel Soto'),
  user('o', 'Otro Grupo', ['otro']),
];
const entry = (uid: string, startDate: string, endDate = startDate, reason?: string): any => ({
  id: `${uid}-${startDate}`,
  uid,
  startDate,
  endDate,
  reason,
});
const service = (date: string, crew = {}, more = {}): any => ({
  id: date,
  groupId: 'g',
  date,
  crew,
  items: [],
  ...more,
});

test('a range covers its first and last day, and any day of a longer event', () => {
  const trip = [entry('a', '2026-12-27', '2027-01-03', 'Viaje')];
  const names = (s: any) => unavailableFor(s, trip, team).map((p) => p.name);
  assert.deepEqual(names(service('2026-12-26')), []);
  assert.deepEqual(names(service('2026-12-27')), ['Ana Ruiz']);
  assert.deepEqual(names(service('2027-01-03')), ['Ana Ruiz']);
  assert.deepEqual(names(service('2027-01-04')), []);
  assert.deepEqual(names(service('2026-12-24', {}, { endDate: '2026-12-27' })), ['Ana Ruiz']);
});

test('only people of the group are listed, and each one once', () => {
  const entries = [
    entry('a', '2026-12-27', '2026-12-27', 'Viaje'),
    entry('a', '2026-12-20', '2026-12-31'),
    entry('o', '2026-12-27'),
    entry('borrado', '2026-12-27'),
  ];
  const found = unavailableFor(service('2026-12-27'), entries, team);
  assert.deepEqual(
    found.map((p) => [p.uid, p.reason]),
    [['a', 'Viaje']]
  );
});

test('a full name is not taken for someone else with the same first name', () => {
  const absent = unavailableFor(service('2026-12-27'), [entry('a', '2026-12-27')], team);
  const named = (text: string) => unavailableNamed(text, absent, team, 'g').map((p) => p.uid);
  assert.deepEqual(named('Ana Ruiz'), ['a']);
  assert.deepEqual(named('Ana Paz'), []);
  assert.deepEqual(named('Daniel y Ana'), ['a']);
  assert.deepEqual(named('—'), []);
});

test('a role needs a replacement until its person answers', () => {
  const crew = { Piano: 'Daniel', Bajo: 'Ana Ruiz' };
  const absent = unavailableFor(service('2026-12-27'), [entry('d', '2026-12-27')], team);
  assert.deepEqual(unavailableRoles(service('2026-12-27', crew), absent, team), ['Piano']);
  const answered = service('2026-12-27', crew, { crewConfirmations: { Piano: 'confirmed' } });
  assert.deepEqual(unavailableRoles(answered, absent, team), []);
});

test('marking dates finds the services where the person already has a place', () => {
  const now = new Date(2026, 11, 23);
  const services = [
    service('2027-01-03', { Bajo: 'Daniel' }),
    service('2026-12-27', { Piano: 'Daniel' }),
    service('2027-01-10', { Piano: 'Daniel' }),
    service('2026-12-31', { Piano: 'Daniel' }, { crewConfirmations: { Piano: 'declined' } }),
    service('2026-12-20', { Piano: 'Daniel' }),
  ];
  const range = { startDate: '2026-12-01', endDate: '2027-01-03' };
  assert.deepEqual(
    assignedDuring(range, services, team[2], team, now).map((a) => [a.service.date, a.roles]),
    [
      ['2026-12-27', ['Piano']],
      ['2027-01-03', ['Bajo']],
    ]
  );
});

test('a replacement starts without the answer of the person they replace', () => {
  const answers = { Piano: 'declined', Bajo: 'confirmed' } as const;
  assert.deepEqual(
    keepAnswers(answers, { Piano: 'Ana', Bajo: 'Lucas' }, { Piano: 'Daniel', Bajo: 'lucas ' }),
    { Bajo: 'confirmed' }
  );
  assert.equal(keepAnswers(undefined, {}, { Piano: 'Ana' }), undefined);
});

test('ranges read as plain Spanish', () => {
  assert.equal(formatRange(entry('a', '2026-12-27')), 'Domingo, 27 de diciembre');
  assert.equal(formatRange(entry('a', '2027-01-03', '2027-01-17')), 'Del 3 al 17 de enero');
  assert.equal(
    formatRange(entry('a', '2026-12-28', '2027-01-04')),
    'Del 28 de diciembre al 4 de enero'
  );
});
