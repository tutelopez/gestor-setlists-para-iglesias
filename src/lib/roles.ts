import { CREW_ROLES } from '../types.ts';

/** What a member can play or sing, plus those who only direct. */
export const MEMBER_ROLES: string[] = [...CREW_ROLES, 'Dirección / Líder'];

/** The longest `instrument` that firestore.rules accepts. */
export const MAX_INSTRUMENT_LENGTH = 100;

/** A member's roles are kept in `instrument` as one text: "Piano, Voz principal". */
export function parseRoles(instrument: string | undefined): string[] {
  return (instrument || '')
    .split(',')
    .map((role) => role.trim())
    .filter(Boolean);
}

/** Adds or removes a role. Known roles keep the order of the crew, whatever was tapped first. */
export function toggleRole(instrument: string | undefined, role: string): string {
  const current = parseRoles(instrument);
  const next = current.includes(role) ? current.filter((r) => r !== role) : [...current, role];
  return [
    ...next.filter((r) => !MEMBER_ROLES.includes(r)),
    ...MEMBER_ROLES.filter((r) => next.includes(r)),
  ].join(', ');
}
