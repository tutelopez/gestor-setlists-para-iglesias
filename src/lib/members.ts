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

/** Groups whose services a leader prepares: all of them for the superadmin. */
export function groupsLedBy(
  user: Pick<UserProfile, 'uid' | 'role' | 'groupIds'>,
  groups: WorshipGroup[]
): WorshipGroup[] {
  if (user.role === 'superadmin') return groups;
  if (user.role !== 'admin') return [];
  return groups.filter((g) => g.adminId === user.uid || user.groupIds.includes(g.id));
}

/** Whether what is sent to a group reaches this person. The superadmin hears about all of them. */
export function hearsGroup(
  user: Pick<UserProfile, 'role' | 'groupIds'>,
  groupId: string
): boolean {
  return (
    user.role === 'superadmin' ||
    groupId === 'all' ||
    user.groupIds.length === 0 ||
    user.groupIds.includes(groupId)
  );
}

/**
 * Whether a notice for the leaders of a group is for this person. It must match who gets the
 * push notification, which the `send-push` function decides.
 */
export function receivesLeaderNotices(
  user: Pick<UserProfile, 'role' | 'groupIds'>,
  groupId: string
): boolean {
  return user.role !== 'musician' && hearsGroup(user, groupId);
}

/** What still arrives with "Silenciar recordatorios": the leader's own notices and the live stage. */
export function soundsWhenMuted(category: string | undefined): boolean {
  return category === 'manual' || category === 'all_live_stage';
}

const INVITE_PARAM = 'invite';

/** Link that asks a new person for this group, and adds someone who is already in the app. */
export function inviteUrl(origin: string, groupId: string): string {
  return `${origin}/?${INVITE_PARAM}=${encodeURIComponent(groupId)}`;
}

/** Group id carried by a link made with `inviteUrl`, e.g. from `window.location.search`. */
export function groupIdFromInvite(search: string): string {
  return new URLSearchParams(search).get(INVITE_PARAM) || '';
}
