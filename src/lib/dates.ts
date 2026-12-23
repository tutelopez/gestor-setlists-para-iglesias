export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDaysISO(iso: string, days: number): string {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

/** First weekly rehearsal after `date`, counting from a regular rehearsal day. */
export function rehearsalAfter(regularDate: string, date: string): string {
  let following = addDaysISO(regularDate, 7);
  while (following <= date) following = addDaysISO(following, 7);
  return following;
}

/**
 * Returns the next upcoming Sunday (or today if today is Sunday).
 * Because every Sunday has a service!
 */
export function getNextSundayISO(from = new Date()): string {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const day = d.getDay(); // 0 = Sunday
  const diff = day === 0 ? 0 : 7 - day;
  d.setDate(d.getDate() + diff);
  return toISODate(d);
}

/**
 * Generates an array of the next N Sundays starting from the next Sunday.
 */
export function getUpcomingSundays(count = 8, from = new Date()): string[] {
  const first = parseISODate(getNextSundayISO(from));
  const result: string[] = [];
  for (let i = 0; i < count; i++) {
    const d = new Date(first);
    d.setDate(first.getDate() + i * 7);
    result.push(toISODate(d));
  }
  return result;
}

export function formatSpanishDate(iso: string): string {
  const d = parseISODate(iso);
  return new Intl.DateTimeFormat('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(d);
}

export function formatSpanishMonthYear(iso: string): string {
  const d = parseISODate(iso);
  return new Intl.DateTimeFormat('es-ES', {
    month: 'long',
    year: 'numeric',
  }).format(d);
}

export function daysUntilDate(iso: string): number {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = parseISODate(iso);
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export interface ComputedNextRehearsal {
  date: string; // Effective YYYY-MM-DD
  time: string; // Effective HH:mm
  regularDate: string; // What the fixed weekly date would have been
  followingRehearsalDate: string; // Next week's regular rehearsal YYYY-MM-DD (for postponing)
  isOverridden: boolean;
  overrideReason?: string;
}

/**
 * Computes the next upcoming rehearsal from a fixed weekly weekday + time,
 * honoring a one-time date/time override and automatically reverting to the
 * fixed weekly schedule once that occurrence has passed.
 */
export function getNextRehearsalOccurrence(
  config: {
    weekday: number;
    time: string;
    overrideOriginalDate?: string;
    overrideNewDate?: string;
    overrideNewTime?: string;
    overrideReason?: string;
  },
  from = new Date()
): ComputedNextRehearsal {
  const today = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const todayISO = toISODate(today);

  // Find next occurrence of `config.weekday` (including today if rehearsal time hasn't passed by >2h)
  const currentDay = today.getDay();
  let diff = (config.weekday - currentDay + 7) % 7;
  if (diff === 0) {
    const [hh, mm] = (config.time || '18:30').split(':').map(Number);
    const rehearsalEndToday = new Date(
      from.getFullYear(),
      from.getMonth(),
      from.getDate(),
      (hh || 18) + 2,
      mm || 30
    );
    if (from > rehearsalEndToday) {
      diff = 7;
    }
  }

  const regularTarget = new Date(today);
  regularTarget.setDate(today.getDate() + diff);
  const regularISO = toISODate(regularTarget);

  // A one-time change lasts until its new date, also when the day it replaced already passed
  if (config.overrideNewDate && config.overrideNewDate >= todayISO) {
    return {
      date: config.overrideNewDate,
      time: config.overrideNewTime || config.time || '18:30',
      regularDate: regularISO,
      followingRehearsalDate: rehearsalAfter(
        config.overrideOriginalDate || regularISO,
        config.overrideNewDate
      ),
      isOverridden: config.overrideNewDate !== regularISO || Boolean(config.overrideNewTime && config.overrideNewTime !== config.time),
      overrideReason: config.overrideReason,
    };
  }

  return {
    date: regularISO,
    time: config.time || '18:30',
    regularDate: regularISO,
    followingRehearsalDate: rehearsalAfter(regularISO, regularISO),
    isOverridden: false,
  };
}


const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** "Domingo, 27 de diciembre" */
export function formatLongDate(iso: string): string {
  return capitalize(formatSpanishDate(iso));
}

/** "Domingo 27" */
export function formatDayName(iso: string): string {
  const d = parseISODate(iso);
  const weekday = new Intl.DateTimeFormat('es-ES', { weekday: 'long' }).format(d);
  return `${capitalize(weekday)} ${d.getDate()}`;
}

/** "Diciembre", with the year when it isn't the current one */
export function formatMonthTitle(iso: string, from = new Date()): string {
  const d = parseISODate(iso);
  const month = capitalize(new Intl.DateTimeFormat('es-ES', { month: 'long' }).format(d));
  return d.getFullYear() === from.getFullYear() ? month : `${month} de ${d.getFullYear()}`;
}
