import type { ServicePlan, Song } from '../types';
import { normalizeText } from './vocals.ts';

const REST_DAYS = 28;

export interface SongSuggestion {
  song: Song;
  daysSince: number | null; // null when it was never played
}

/**
 * Songs worth bringing back to a service: not in it yet and unused for at least four weeks,
 * the longest-rested first. Counts both the "Tocado" history and earlier setlists.
 */
export function suggestRestedSongs(
  plan: Pick<ServicePlan, 'groupId' | 'date' | 'items'>,
  songs: Song[],
  services: Pick<ServicePlan, 'groupId' | 'date' | 'items'>[],
  tag = '',
  limit = 5
): SongSuggestion[] {
  const lastUse = new Map<string, string>();
  const note = (songId: string, date: string | undefined) => {
    const day = date?.slice(0, 10);
    if (day && day < plan.date && day > (lastUse.get(songId) || '')) lastUse.set(songId, day);
  };
  for (const song of songs) note(song.id, song.lastPlayedAt);
  for (const service of services) {
    if (service.groupId !== plan.groupId) continue;
    for (const item of service.items) if (!item.skipped) note(item.songId, service.date);
  }

  const inPlan = new Set(plan.items.map((i) => i.songId));
  const wanted = normalizeText(tag);
  return songs
    .filter((s) => !inPlan.has(s.id))
    .filter((s) => !wanted || s.tags?.some((t) => normalizeText(t) === wanted))
    .map((song) => {
      const last = lastUse.get(song.id);
      const daysSince = last
        ? Math.round((Date.parse(plan.date) - Date.parse(last)) / 86_400_000)
        : null;
      return { song, daysSince };
    })
    .filter((s) => s.daysSince === null || s.daysSince >= REST_DAYS)
    .sort(
      (a, b) =>
        (b.daysSince ?? Infinity) - (a.daysSince ?? Infinity) ||
        a.song.title.localeCompare(b.song.title, 'es')
    )
    .slice(0, limit);
}
