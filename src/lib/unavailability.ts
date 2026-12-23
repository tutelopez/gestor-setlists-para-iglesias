import { CREW_ROLES, type ServicePlan, type Unavailability, type UserProfile } from '../types.ts';
import { formatLongDate, parseISODate } from './dates.ts';
import { assignedRoles, isServiceOver, myAnswer, rolesOf } from './service.ts';
import { matchUsersByName, splitPeople } from './vocals.ts';

type Dates = Pick<ServicePlan, 'date' | 'endDate'>;
type Range = Pick<Unavailability, 'startDate' | 'endDate'>;

/** Dates are YYYY-MM-DD, so they compare in order as text. */
function overlaps(range: Range, service: Dates): boolean {
  return range.startDate <= (service.endDate || service.date) && range.endDate >= service.date;
}

/** "Domingo, 27 de diciembre", "Del 3 al 17 de enero" or "Del 28 de diciembre al 4 de enero" */
export function formatRange({ startDate, endDate }: Range): string {
  if (startDate === endDate) return formatLongDate(startDate);
  const long = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long' });
  const sameMonth = startDate.slice(0, 7) === endDate.slice(0, 7);
  const start = parseISODate(startDate);
  return `Del ${sameMonth ? start.getDate() : long.format(start)} al ${long.format(parseISODate(endDate))}`;
}

export interface UnavailablePerson {
  uid: string;
  name: string;
  instrument?: string;
  reason?: string;
}

/** Members of the service's group who marked that they can't make it, once each. */
export function unavailableFor(
  service: Dates & Pick<ServicePlan, 'groupId'>,
  entries: Unavailability[],
  users: UserProfile[]
): UnavailablePerson[] {
  const people = new Map<string, UnavailablePerson>();
  for (const entry of entries) {
    if (!overlaps(entry, service)) continue;
    const user = users.find((u) => u.uid === entry.uid);
    if (!user || user.status !== 'approved') continue;
    if (user.groupIds.length > 0 && !user.groupIds.includes(service.groupId)) continue;
    people.set(entry.uid, {
      uid: entry.uid,
      name: user.displayName,
      instrument: user.instrument,
      reason: entry.reason || people.get(entry.uid)?.reason,
    });
  }
  return [...people.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

/** Which of those people a typed crew name, such as "Juli y Fede", refers to. */
export function unavailableNamed(
  text: string,
  unavailable: UnavailablePerson[],
  users: UserProfile[],
  groupId: string
): UnavailablePerson[] {
  if (unavailable.length === 0) return [];
  // The whole group, so that a full name isn't taken for someone else with the same first name
  const team = users.filter(
    (u) => u.status === 'approved' && (u.groupIds.length === 0 || u.groupIds.includes(groupId))
  );
  const uids = new Set(
    splitPeople(text).flatMap((name) => matchUsersByName(name, team).map((u) => u.uid))
  );
  return unavailable.filter((p) => uids.has(p.uid));
}

/** Assigned roles whose person marked the date and hasn't answered for this service. */
export function unavailableRoles(
  service: ServicePlan,
  unavailable: UnavailablePerson[],
  users: UserProfile[]
): string[] {
  return assignedRoles(service).filter(
    (role) =>
      (service.crewConfirmations?.[role] || 'pending') === 'pending' &&
      unavailableNamed(service.crew[role], unavailable, users, service.groupId).length > 0
  );
}

/** Upcoming services where this person already has a place on the dates being marked. */
export function assignedDuring(
  range: Range,
  services: ServicePlan[],
  user: UserProfile,
  users: UserProfile[],
  now = new Date()
): { service: ServicePlan; roles: string[] }[] {
  return services
    .filter(
      (s) =>
        overlaps(range, s) &&
        !isServiceOver(s, now) &&
        (user.groupIds.length === 0 || user.groupIds.includes(s.groupId))
    )
    .map((service) => ({ service, roles: rolesOf(service, user, users) }))
    .filter(({ service, roles }) => roles.length > 0 && myAnswer(service, roles) !== 'declined')
    .sort((a, b) => a.service.date.localeCompare(b.service.date));
}

/** Answers that still hold after editing the crew: a new person in a role hasn't answered. */
export function keepAnswers(
  crewConfirmations: ServicePlan['crewConfirmations'],
  before: Record<string, string>,
  after: Record<string, string>
): ServicePlan['crewConfirmations'] {
  if (!crewConfirmations) return crewConfirmations;
  const people = (crew: Record<string, string>, role: string) =>
    splitPeople(crew[role] || '')
      .join('|')
      .toLowerCase();
  const changed = new Set<string>(
    CREW_ROLES.filter((role) => people(before, role) !== people(after, role))
  );
  return Object.fromEntries(
    Object.entries(crewConfirmations).filter(([role]) => !changed.has(role))
  );
}
