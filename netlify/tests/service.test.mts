import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  assignedRoles,
  countdownLabel,
  describeRoles,
  isServiceOver,
  myAnswer,
  rolesOf,
} from '../../src/lib/service.ts';

const user = (uid: string, displayName: string, instrument = ''): any => ({
  uid,
  displayName,
  instrument,
});
const mateo = user('m', 'Mateo López', 'Guitarra eléctrica');
const ana = user('a', 'Ana Ruiz');
const susana = user('s', 'Susana Paz');
const team = [mateo, ana, susana];

test('a role belongs to the person written in it, not to whoever plays that instrument', () => {
  const service = { crew: { 'Guitarra eléctrica': 'Daniel', Bajo: '—', 'Voz principal': 'Susana' } };
  assert.deepEqual(rolesOf(service, mateo, team), []);
  assert.deepEqual(rolesOf(service, ana, team), []);
  assert.deepEqual(rolesOf(service, susana, team), ['Voz principal']);
  assert.deepEqual(assignedRoles(service), ['Guitarra eléctrica', 'Voz principal']);
});

test('someone with two roles sees both and answers for both', () => {
  const crew = { Piano: 'Ana', 'Voz principal': 'Juli y Ana' };
  const roles = rolesOf({ crew }, ana, team);
  assert.deepEqual(roles, ['Piano', 'Voz principal']);
  assert.equal(describeRoles(roles), 'Tocas el piano y eres la voz principal');
  assert.equal(myAnswer({ crewConfirmations: { Piano: 'confirmed' } }, roles), 'pending');
  assert.equal(
    myAnswer({ crewConfirmations: { Piano: 'confirmed', 'Voz principal': 'confirmed' } }, roles),
    'confirmed'
  );
  assert.equal(myAnswer({ crewConfirmations: { Piano: 'declined' } }, roles), 'declined');
  assert.equal(myAnswer({}, []), 'pending');
});

test('the countdown follows the local date and time', () => {
  const service = { date: '2026-12-27', time: '10:00' };
  assert.equal(countdownLabel(service, new Date(2026, 11, 23, 23, 30)), 'En 4 días');
  assert.equal(countdownLabel(service, new Date(2026, 11, 26, 23, 30)), 'Mañana');
  assert.equal(countdownLabel(service, new Date(2026, 11, 27, 7, 30)), 'Es hoy, faltan 2 horas');
  assert.equal(countdownLabel(service, new Date(2026, 11, 27, 9, 20)), 'Es hoy, faltan 40 minutos');
  assert.equal(countdownLabel(service, new Date(2026, 11, 27, 10, 5)), 'Es ahora');
});

test('a service leaves the home screen after it ends, and an event after its last day', () => {
  const service = { date: '2026-12-27', time: '10:00' };
  assert.equal(isServiceOver(service, new Date(2026, 11, 27, 12, 0)), false);
  assert.equal(isServiceOver(service, new Date(2026, 11, 27, 13, 1)), true);
  const event = { date: '2026-12-26', endDate: '2026-12-28', time: '19:00' };
  assert.equal(isServiceOver(event, new Date(2026, 11, 28, 20, 0)), false);
});
