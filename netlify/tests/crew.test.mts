import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isInCrew, membersForRole, toggleInCrew } from '../../src/lib/crew.ts';
import { buildServiceItem } from '../../src/lib/vocals.ts';
import type { Song } from '../../src/types.ts';

const julieta = { uid: 'j', displayName: 'Julieta Pérez', instrument: 'Voz principal' };
const julian = { uid: 'n', displayName: 'Julián Soto', instrument: 'Piano, Voz de apoyo' };
const fede = { uid: 'f', displayName: 'Fede Ruiz', instrument: 'Bajo' };
const team = [julieta, julian, fede];

test('tapping a member adds them and tapping again removes them', () => {
  assert.equal(toggleInCrew('', fede, team), 'Fede Ruiz');
  assert.equal(toggleInCrew('—', fede, team), 'Fede Ruiz');
  assert.equal(toggleInCrew('Fede Ruiz', fede, team), '');
});

test('names already typed stay, and a short one counts as the member', () => {
  assert.equal(toggleInCrew('Un invitado', fede, team), 'Un invitado, Fede Ruiz');
  assert.equal(isInCrew('fede y Un invitado', fede, team), true);
  assert.equal(toggleInCrew('fede y Un invitado', fede, team), 'Un invitado');
});

test('a short name shared by two members is replaced by the one chosen', () => {
  assert.equal(isInCrew('Juli', julieta, team), false);
  assert.equal(isInCrew('Juli', julian, team), false);
  assert.equal(toggleInCrew('Juli', julieta, team), 'Julieta Pérez');
});

test('who plays the role comes first, and any singer is offered for every voice', () => {
  assert.deepEqual(membersForRole('Bajo', team), { players: [fede], others: [julian, julieta] });
  assert.deepEqual(membersForRole('Voz principal', team).players, [julieta, julian]);
  assert.deepEqual(membersForRole('Batería', team).players, []);
});

test('a full name in the crew finds the short name of the song, but not another person', () => {
  const song = {
    id: 's1',
    originalKey: 'E',
    vocalists: [
      { name: 'Fede', key: 'D' },
      { name: 'Juli', key: 'C' },
      { name: 'Ana Gómez', key: 'A' },
    ],
  } as Song;
  assert.equal(buildServiceItem(song, 'Julieta Pérez').leadVocal, 'Juli');
  assert.equal(buildServiceItem(song, 'Ana Torres').leadVocal, 'Fede');
});
