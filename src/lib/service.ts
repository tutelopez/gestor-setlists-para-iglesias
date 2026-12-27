import { CREW_ROLES, MULTIMEDIA_ROLE, type ServicePlan, type UserProfile } from '../types.ts';
import { CLOSING_WINDOW_MS, closesAt } from './closing.ts';
import { getUpcomingSundays, toISODate } from './dates.ts';
import type { LiveSessions } from './live.ts';
import { matchUsersByName, splitPeople } from './vocals.ts';

const ROLE_PHRASES: Record<string, string> = {
  Piano: 'tocas el piano',
  Bajo: 'tocas el bajo',
  'Guitarra eléctrica': 'tocas la guitarra eléctrica',
  'Guitarra acústica': 'tocas la guitarra acústica',
  Batería: 'tocas la batería',
  'Voz principal': 'eres la voz principal',
  'Voz de apoyo': 'haces voz de apoyo',
  'Segunda voz de apoyo': 'haces segunda voz de apoyo',
  [MULTIMEDIA_ROLE]: 'estás en sonido y multimedia',
};

function serviceStart(service: Pick<ServicePlan, 'date' | 'time'>): Date {
  const [y, m, d] = service.date.split('-').map(Number);
  const [hh, mm] = (service.time || '10:00').split(':').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0);
}

type Closing = Pick<
  ServicePlan,
  'id' | 'groupId' | 'date' | 'endDate' | 'time' | 'finishedAt' | 'reopenedAt'
>;

const lastStart = (service: Closing) =>
  serviceStart({ date: service.endDate || service.date, time: service.time }).getTime();

/** True once it was closed, or when nobody did and its time has passed (see `closesAt`). */
export function isServiceOver(
  service: Closing,
  now = new Date(),
  sessions?: LiveSessions
): boolean {
  if (service.finishedAt) return true;
  return now.getTime() > closesAt(service, lastStart(service), sessions);
}

/** Its songs can still be chosen or closed: it is today's, and it isn't over. */
export function isUnderway(
  service: Closing & Pick<ServicePlan, 'updatedAt'>,
  now = new Date(),
  sessions?: LiveSessions
): boolean {
  return (
    Boolean(service.updatedAt) &&
    service.date <= toISODate(now) &&
    !isServiceOver(service, now, sessions)
  );
}

/** Closed by mistake: the same day it can be opened again. */
export function canReopen(
  service: Closing & Pick<ServicePlan, 'updatedAt'>,
  now = new Date(),
  sessions?: LiveSessions
): boolean {
  return (
    Boolean(service.updatedAt) &&
    isServiceOver(service, now, sessions) &&
    now.getTime() < lastStart(service) + CLOSING_WINDOW_MS
  );
}

export function sortServices<T extends Pick<ServicePlan, 'date' | 'time'>>(services: T[]): T[] {
  return [...services].sort(
    (a, b) => a.date.localeCompare(b.date) || (a.time || '10:00').localeCompare(b.time || '10:00')
  );
}

/**
 * A group's services in order, with an empty plan (updatedAt '') for each of the next
 * Sundays that nobody has prepared yet, because every Sunday has a service.
 */
export function agendaServices(
  services: ServicePlan[],
  groupId: string,
  now = new Date()
): ServicePlan[] {
  const saved = services.filter((s) => s.groupId === groupId);
  const missing = getUpcomingSundays(6, now).filter(
    (date) => !saved.some((s) => s.date === date && (s.type || 'sunday') === 'sunday')
  );
  return sortServices([
    ...saved,
    ...missing.map((date) => ({
      id: `${groupId}_${date}`,
      groupId,
      type: 'sunday' as const,
      date,
      time: '10:00',
      title: 'Culto Dominical',
      items: [],
      crew: {},
      autoNotifyEnabled: true,
      updatedAt: '',
    })),
  ]);
}

/** Crew roles with someone assigned. */
export function assignedRoles(service: Pick<ServicePlan, 'crew'> | undefined): string[] {
  return CREW_ROLES.filter((role) => splitPeople(service?.crew?.[role] || '').length > 0);
}

/** Roles that a person has in a service, found by the name written in the crew. */
export function rolesOf(
  service: Pick<ServicePlan, 'crew'> | undefined,
  user: UserProfile | null | undefined,
  users: UserProfile[]
): string[] {
  if (!user) return [];
  const known = users.some((u) => u.uid === user.uid) ? users : [...users, user];
  return assignedRoles(service).filter((role) =>
    splitPeople(service?.crew?.[role] || '').some((name) =>
      matchUsersByName(name, known).some((u) => u.uid === user.uid)
    )
  );
}

/** "Tocas el piano y eres la voz principal" */
export function describeRoles(roles: string[]): string {
  const phrases = roles.map((role) => ROLE_PHRASES[role] || `estás en ${role.toLowerCase()}`);
  const text =
    phrases.length > 1
      ? `${phrases.slice(0, -1).join(', ')} y ${phrases[phrases.length - 1]}`
      : phrases[0] || '';
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** A person's own answer for all their roles: only "confirmed" when every role is. */
export function myAnswer(
  service: Pick<ServicePlan, 'crewConfirmations'> | undefined,
  roles: string[]
): 'confirmed' | 'declined' | 'pending' {
  const statuses = roles.map((role) => service?.crewConfirmations?.[role] || 'pending');
  if (statuses.includes('declined')) return 'declined';
  return statuses.length > 0 && statuses.every((s) => s === 'confirmed') ? 'confirmed' : 'pending';
}

/** "En 4 días", "Mañana", "Es hoy, faltan 40 minutos", "Es ahora" */
export function countdownLabel(
  service: Pick<ServicePlan, 'date' | 'time'>,
  now = new Date()
): string {
  const start = serviceStart(service);
  const midnight = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const days = Math.round((midnight(start) - midnight(now)) / 86_400_000);
  if (days > 1) return `En ${days} días`;
  if (days === 1) return 'Mañana';
  const minutes = Math.ceil((start.getTime() - now.getTime()) / 60_000);
  if (minutes <= 0) return 'Es ahora';
  if (minutes < 60)
    return `Es hoy, ${minutes === 1 ? 'falta 1 minuto' : `faltan ${minutes} minutos`}`;
  const hours = Math.floor(minutes / 60);
  return `Es hoy, ${hours === 1 ? 'falta 1 hora' : `faltan ${hours} horas`}`;
}
