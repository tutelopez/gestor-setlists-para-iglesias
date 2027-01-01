import type { ServicePlan, Song } from '../types';
import { addDaysISO, formatDayName, formatMonthTitle, toISODate } from './dates.ts';

/** What this app needs of an automatic copy; the file has the other lists of the JSON too. */
export interface BackupCopy {
  exportedAt: string;
  songs: Song[];
  services: ServicePlan[];
}

/** They change on their own, so a difference in them is not something to recover. */
const SONG_OWN = ['timesPlayed', 'lastPlayedAt', 'sheetPages', 'createdBy', 'updatedAt'];
const SERVICE_OWN = [
  'crewConfirmations',
  'reminderSentAt',
  'leaderSummarySentAt',
  'pendingNudgeSentAt',
  'vocalWarmupSentAt',
  'updatedAt',
];

const SONG_PARTS: Record<string, string> = {
  lyricsChords: 'letra y acordes',
  title: 'título',
  artist: 'artista',
  originalKey: 'tono',
  preferredKey: 'tono',
  tempo: 'velocidad',
  bpm: 'velocidad',
  youtubeUrl: 'audio',
  rehearsalNotes: 'notas',
  vocalists: 'voces',
  tags: 'etiquetas',
};
const SERVICE_PARTS: Record<string, string> = {
  items: 'canciones',
  crew: 'equipo',
  date: 'fecha',
  endDate: 'fecha',
  time: 'hora',
  title: 'título',
  eventName: 'título',
  notes: 'notas',
};

/** The same for equal contents, whatever the order of their fields; empty is like absent. */
function canonical(value: unknown): string {
  if (value === undefined || value === null || value === '') return '';
  if (Array.isArray(value)) return `[${value.map(canonical).join()}]`;
  if (typeof value === 'object') {
    const fields = Object.entries(value)
      .map(([key, v]) => [key, canonical(v)])
      .filter(([, v]) => v !== '')
      .sort(([a], [b]) => (a < b ? -1 : 1));
    return `{${fields.map(([key, v]) => `${JSON.stringify(key)}:${v}`).join()}}`;
  }
  return JSON.stringify(value);
}

export interface Changed<T> {
  saved: T;
  /** In words, what is different today, e.g. ["letra y acordes", "tono"]. */
  parts: string[];
}

function compareList<T extends { id: string }>(
  saved: T[],
  current: T[],
  own: string[],
  names: Record<string, string>
): { missing: T[]; changed: Changed<T>[] } {
  const today = new Map(current.map((x) => [x.id, x as Record<string, unknown>]));
  const missing: T[] = [];
  const changed: Changed<T>[] = [];
  for (const item of saved) {
    const now = today.get(item.id);
    if (!now) {
      missing.push(item);
      continue;
    }
    const before = item as Record<string, unknown>;
    const fields = [...new Set([...Object.keys(before), ...Object.keys(now)])].filter(
      (f) => !own.includes(f) && canonical(before[f]) !== canonical(now[f])
    );
    if (fields.length > 0) {
      changed.push({ saved: item, parts: [...new Set(fields.map((f) => names[f] || 'otros datos'))] });
    }
  }
  return { missing, changed };
}

/** What the copy has that was deleted or is different today. */
export function compareWithToday(copy: BackupCopy, songs: Song[], services: ServicePlan[]) {
  const byTitle = (a: Song, b: Song) => a.title.localeCompare(b.title, 'es');
  const byDate = (a: ServicePlan, b: ServicePlan) => b.date.localeCompare(a.date);
  const s = compareList(copy.songs, songs, SONG_OWN, SONG_PARTS);
  const p = compareList(copy.services, services, SERVICE_OWN, SERVICE_PARTS);
  return {
    missingSongs: s.missing.sort(byTitle),
    changedSongs: s.changed.sort((a, b) => byTitle(a.saved, b.saved)),
    missingServices: p.missing.sort(byDate),
    changedServices: p.changed.sort((a, b) => byDate(a.saved, b.saved)),
  };
}

/** Songs of a setlist that are no longer in the repertoire: without them it would have gaps. */
export function songsToBringBack(service: ServicePlan, copy: BackupCopy, songs: Song[]): Song[] {
  const today = new Set(songs.map((s) => s.id));
  const used = new Set(service.items.map((i) => i.songId));
  return copy.songs.filter((s) => used.has(s.id) && !today.has(s.id));
}

/** The song to save: as it was in the copy, without losing how often it was played since. */
export function recoveredSong(saved: Song, current: Song | undefined, uid: string): Song {
  return {
    ...saved,
    timesPlayed: current?.timesPlayed ?? saved.timesPlayed,
    lastPlayedAt: current ? current.lastPlayedAt : saved.lastPlayedAt,
    // The copies don't have the pages. A deleted song keeps its own; one that is still here may have
    // lost some since, so what counts is what it has today
    sheetPages: current ? current.sheetPages : saved.sheetPages,
    // firestore.rules: a new document belongs to who creates it, and that never changes
    createdBy: current?.createdBy ?? uid,
    updatedAt: new Date().toISOString(),
  };
}

/** The service to save: as it was in the copy, with today's answers of who is still in it. */
export function recoveredService(saved: ServicePlan, current?: ServicePlan): ServicePlan {
  const recovered = { ...saved, updatedAt: new Date().toISOString() };
  if (!current) return recovered;
  const confirmations = { ...saved.crewConfirmations };
  for (const [role, person] of Object.entries(saved.crew)) {
    if (current.crew[role] !== person) continue;
    const answer = current.crewConfirmations?.[role];
    if (answer) confirmations[role] = answer;
    else delete confirmations[role];
  }
  return {
    ...recovered,
    crewConfirmations: confirmations,
    // Otherwise the reminders that already went out would be sent again
    finishedAt: current.finishedAt,
    reopenedAt: current.reopenedAt,
    countedSongIds: current.countedSongIds,
    reminderSentAt: current.reminderSentAt,
    leaderSummarySentAt: current.leaderSummarySentAt,
    pendingNudgeSentAt: current.pendingNudgeSentAt,
    vocalWarmupSentAt: current.vocalWarmupSentAt,
  };
}

/** "Hoy, 09:00 hs", "Ayer, 21:00 hs", "Martes 15 de diciembre, 09:00 hs" */
export function formatBackupMoment(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const day = toISODate(date);
  const today = toISODate(now);
  const name =
    day === today
      ? 'Hoy'
      : day === addDaysISO(today, -1)
        ? 'Ayer'
        : `${formatDayName(day)} de ${formatMonthTitle(day, now).toLowerCase()}`;
  const time = [date.getHours(), date.getMinutes()].map((n) => String(n).padStart(2, '0'));
  return `${name}, ${time.join(':')} hs`;
}

const STALE_MS = 24 * 3600_000;

/** Copies are made every 6 hours; after a day without one, something is wrong. */
export function isBackupStale(iso: string, now = Date.now()): boolean {
  return now - Date.parse(iso) > STALE_MS;
}
