import type { UserProfile, WorshipGroup } from '../types';

/**
 * Adding a member used to create a profile of its own ("pre-..."), which never got joined to
 * the person's account.
 */
export function isOldInvite(user: Pick<UserProfile, 'uid'>): boolean {
  return user.uid.startsWith('pre-');
}

/** Who is in a group. The group's own list is not kept up to date: the profiles are. */
export function membersOf(users: UserProfile[], groupId: string): UserProfile[] {
  return users.filter(
    (u) => u.status === 'approved' && !isOldInvite(u) && u.groupIds.includes(groupId)
  );
}

export function groupNames(groupIds: string[], groups: WorshipGroup[]): string {
  return groups
    .filter((g) => groupIds.includes(g.id))
    .map((g) => g.name)
    .join(', ');
}

/**
 * The groups someone gets when they are let in: the ones they already had, or else the one
 * they asked for, or else the leader's. Groups that were deleted don't count.
 */
export function groupsOnApproval(
  user: Pick<UserProfile, 'groupIds' | 'requestedGroupId'>,
  groups: WorshipGroup[],
  leaderGroupId: string
): string[] {
  const exists = (id?: string) => Boolean(id && groups.some((g) => g.id === id));
  const kept = user.groupIds.filter(exists);
  if (kept.length > 0) return kept;
  const group = [user.requestedGroupId, leaderGroupId].find(exists);
  return group ? [group] : [];
}
