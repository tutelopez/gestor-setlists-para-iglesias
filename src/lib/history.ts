import type { ServicePlan, ServiceSongItem, Song } from '../types';
import { formatLongDate, parseISODate } from './dates.ts';
import type { LiveSessions } from './live.ts';
import { isServiceOver, sortServices } from './service.ts';
import { normalizeText } from './vocals.ts';

/** A group's services that are over, the latest first. */
export function pastServices(
  services: ServicePlan[],
  groupId: string,
  now = new Date(),
  sessions?: LiveSessions
): ServicePlan[] {
  return sortServices(
    services.filter((s) => s.groupId === groupId && isServiceOver(s, now, sessions))
  ).reverse();
}

export interface PlayedSong {
  item: ServiceSongItem;
  song: Song;
  index: number; // Position in the service's setlist
}

/** The songs of a service in playing order, without those skipped or deleted from the repertoire. */
export function playedSongs(service: Pick<ServicePlan, 'items'>, songs: Song[]): PlayedSong[] {
  return service.items.flatMap((item, index) => {
    const song = songs.find((s) => s.id === item.songId);
    return song && !item.skipped ? [{ item, song, index }] : [];
  });
}

/**
 * Past services with their songs. A search leaves only the songs that match by title, artist
 * or who sang them, and the services that have one.
 */
export function searchHistory(
  past: ServicePlan[],
  songs: Song[],
  query = ''
): { service: ServicePlan; played: PlayedSong[] }[] {
  const q = normalizeText(query);
  const all = past.map((service) => ({ service, played: playedSongs(service, songs) }));
  if (!q) return all;
  return all
    .map(({ service, played }) => ({
      service,
      played: played.filter(({ item, song }) =>
        [song.title, song.artist, item.leadVocal || ''].some((text) =>
          normalizeText(text).includes(q)
        )
      ),
    }))
    .filter(({ played }) => played.length > 0);
}

/** "Domingo, 20 de diciembre", with the year when it isn't the current one */
export function formatPastDate(iso: string, now = new Date()): string {
  const year = parseISODate(iso).getFullYear();
  return year === now.getFullYear() ? formatLongDate(iso) : `${formatLongDate(iso)} de ${year}`;
}
