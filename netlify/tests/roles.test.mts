import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseRoles, toggleRole } from '../../src/lib/roles.ts';
import { warmupRecipients } from '../../src/lib/vocals.ts';

test('a member can sing and play, in the order of the crew', () => {
  const both = toggleRole(toggleRole('', 'Voz principal'), 'Piano');
  assert.equal(both, 'Piano, Voz principal');
  assert.equal(toggleRole(both, 'Piano'), 'Voz principal');
});

test('a role saved before stays, and those with a slash are one role', () => {
  assert.equal(toggleRole('Dirección General', 'Bajo'), 'Dirección General, Bajo');
  assert.deepEqual(parseRoles('Piano, Dirección / Líder'), ['Piano', 'Dirección / Líder']);
  assert.deepEqual(parseRoles(undefined), []);
});

test('who plays and also sings is told to warm up when no singer is named', () => {
  const users = [
    { uid: 'a', displayName: 'Ana', instrument: 'Piano, Voz de apoyo' },
    { uid: 'b', displayName: 'Beto', instrument: 'Bajo' },
  ];
  assert.deepEqual(
    warmupRecipients({ crew: {}, leadVocals: [] }, users).map((u) => u.uid),
    ['a']
  );
});
