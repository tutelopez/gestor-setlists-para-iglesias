import type { UserProfile } from '../types.ts';
import { parseRoles } from './roles.ts';
import { matchUsersByName, normalizeText, splitPeople, VOICE_ROLES } from './vocals.ts';

type Member = Pick<UserProfile, 'uid' | 'displayName' | 'instrument'>;

/** Whether a name written in the crew can only be this member, and not someone who shares it. */
function refersTo(name: string, member: Member, team: Member[]): boolean {
  if (normalizeText(name) === normalizeText(member.displayName)) return true;
  const found = matchUsersByName(name, team);
  return found.length === 1 && found[0].uid === member.uid;
}

/** Whether a crew field, such as "Juli y Fede", already has this member. */
export function isInCrew(text: string, member: Member, team: Member[]): boolean {
  return splitPeople(text).some((name) => refersTo(name, member, team));
}

/**
 * Adds or removes a member in a crew field, keeping the other names as they were written.
 * A short name that could be several people gives way to the full name of the one chosen.
 */
export function toggleInCrew(text: string, member: Member, team: Member[]): string {
  const names = splitPeople(text);
  if (isInCrew(text, member, team)) {
    return names.filter((name) => !refersTo(name, member, team)).join(', ');
  }
  const isVague = (name: string) =>
    matchUsersByName(name, team).some((m) => m.uid === member.uid) &&
    !team.some((m) => refersTo(name, m, team));
  return [...names.filter((name) => !isVague(name)), member.displayName.trim()].join(', ');
}

/**
 * The group in two parts: who plays this role according to their profile, and the rest.
 * Anyone who sings is offered for every voice, after those registered for that one.
 */
export function membersForRole<T extends Member>(
  role: string,
  team: T[]
): { players: T[]; others: T[] } {
  const voices: readonly string[] = VOICE_ROLES;
  const rank = (member: T) => {
    const roles = parseRoles(member.instrument);
    if (roles.includes(role)) return 0;
    return voices.includes(role) && roles.some((r) => voices.includes(r)) ? 1 : 2;
  };
  const sorted = [...team].sort(
    (a, b) => rank(a) - rank(b) || a.displayName.localeCompare(b.displayName, 'es')
  );
  return {
    players: sorted.filter((m) => rank(m) < 2),
    others: sorted.filter((m) => rank(m) === 2),
  };
}
