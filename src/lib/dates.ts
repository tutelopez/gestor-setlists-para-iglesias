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
