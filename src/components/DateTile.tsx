import { parseISODate } from '../lib/dates';

/** Weekday over day number, e.g. "dom 27". `next` marks the upcoming service. */
export function DateTile({ date, next = false }: { date: string; next?: boolean }) {
  const day = parseISODate(date);
  const weekday = new Intl.DateTimeFormat('es-ES', { weekday: 'short' }).format(day);
  return (
    <span className={`date-tile ${next ? 'next' : ''}`}>
      {weekday.replace('.', '')}
      <strong>{day.getDate()}</strong>
    </span>
  );
}
