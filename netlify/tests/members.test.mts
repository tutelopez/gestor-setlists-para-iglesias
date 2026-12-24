import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  groupIdFromInvite,
  groupNames,
  groupsOnApproval,
  hearsGroup,
  inviteUrl,
  membersOf,
  receivesLeaderNotices,
} from '../../src/lib/members.ts';

const groups: any = [
  { id: 'g1', name: 'Domingos' },
  { id: 'g2', name: 'Jóvenes' },
];

test('al aprobar, entra al grupo que pidió aunque sea de otro líder', () => {
  assert.deepEqual(groupsOnApproval({ groupIds: [], requestedGroupId: 'g2' }, groups, 'g1'), ['g2']);
});

test('si el grupo que pidió ya no existe, entra al del líder', () => {
  assert.deepEqual(groupsOnApproval({ groupIds: [], requestedGroupId: 'x' }, groups, 'g1'), ['g1']);
  assert.deepEqual(groupsOnApproval({ groupIds: [] }, groups, 'x'), []);
});

test('quien recupera el acceso vuelve a sus grupos que siguen existiendo', () => {
  const user = { groupIds: ['g2', 'x'], requestedGroupId: 'g1' };
  assert.deepEqual(groupsOnApproval(user, groups, 'g1'), ['g2']);
});

test('cuenta solo a los aprobados del grupo, sin las altas anteriores', () => {
  const person = (uid: string, status: string, groupIds: string[]): any => ({ uid, status, groupIds });
  const users = [
    person('a', 'approved', ['g1', 'g2']),
    person('b', 'rejected', ['g1']),
    person('pre-1', 'approved', ['g1']),
    person('c', 'approved', ['g2']),
  ];
  assert.deepEqual(membersOf(users, 'g1').map((u) => u.uid), ['a']);
});

test('nombra los grupos que existen', () => {
  assert.equal(groupNames(['g2', 'x', 'g1'], groups), 'Domingos, Jóvenes');
});

test('los avisos de líder son para los líderes de ese grupo y el superadmin', () => {
  const user = (role: string, groupIds: string[]): any => ({ role, groupIds });
  assert.equal(receivesLeaderNotices(user('admin', ['g1']), 'g1'), true);
  assert.equal(receivesLeaderNotices(user('admin', ['g2']), 'g1'), false);
  assert.equal(receivesLeaderNotices(user('admin', ['g2']), 'all'), true);
  assert.equal(receivesLeaderNotices(user('admin', []), 'g1'), true);
  assert.equal(receivesLeaderNotices(user('superadmin', ['g2']), 'g1'), true);
  assert.equal(receivesLeaderNotices(user('musician', ['g1']), 'g1'), false);
});

test('los avisos para todo un grupo son para quienes están en él', () => {
  const user = (role: string, groupIds: string[]): any => ({ role, groupIds });
  assert.equal(hearsGroup(user('musician', ['g1']), 'g1'), true);
  assert.equal(hearsGroup(user('musician', ['g2']), 'g1'), false);
  assert.equal(hearsGroup(user('musician', ['g1', 'g2']), 'g1'), true);
  assert.equal(hearsGroup(user('musician', ['g2']), 'all'), true);
  assert.equal(hearsGroup(user('admin', ['g2']), 'g1'), false);
  assert.equal(hearsGroup(user('superadmin', ['g2']), 'g1'), true);
});

test('el link de invitación lleva el grupo', () => {
  const url = new URL(inviteUrl('https://app.example', 'grp a&b'));
  assert.equal(groupIdFromInvite(url.search), 'grp a&b');
  assert.equal(groupIdFromInvite('?servicio=1'), '');
});
