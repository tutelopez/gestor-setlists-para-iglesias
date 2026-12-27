import type { ServicePlan, ServiceSongItem } from '../types.ts';
import type { LiveSessions } from './live.ts';

/** A service closes by itself this long after it starts. */
export const SERVICE_MS = 3 * 60 * 60 * 1000;
/** It waits while someone is directing live, or after reopening it, until this long goes by. */
export const IDLE_MS = 60 * 60 * 1000;
/** After this long it is history: it can no longer be reopened or closed by the scheduler. */
export const CLOSING_WINDOW_MS = 24 * 60 * 60 * 1000;

type Closable = Pick<ServicePlan, 'id' | 'groupId' | 'reopenedAt'>;

/** The live sessions that end with a service: its own, and those not opened from any setlist. */
export function sessionsOf(service: Pick<ServicePlan, 'id' | 'groupId'>, sessions?: LiveSessions) {
  return Object.values(sessions || {}).filter(
    (s) =>
      s?.active && s.groupId === service.groupId && (!s.serviceId || s.serviceId === service.id)
  );
}

/** When it closes by itself, in milliseconds. `startMs` is the start of its last day. */
export function closesAt(service: Closable, startMs: number, sessions?: LiveSessions): number {
  const lastUses = [service.reopenedAt, ...sessionsOf(service, sessions).map((s) => s?.updatedAt)]
    .map((iso) => Date.parse(iso || '') + IDLE_MS)
    .filter((ms) => !Number.isNaN(ms));
  return Math.max(startMs + SERVICE_MS, ...lastUses);
}

/** Songs to count one more time, or one less, after closing a service or correcting its setlist. */
export function countChange(items: ServiceSongItem[], counted: string[] = []) {
  const played = [...new Set(items.filter((i) => !i.skipped).map((i) => i.songId))];
  return {
    played,
    added: played.filter((id) => !counted.includes(id)),
    removed: counted.filter((id) => !played.includes(id)),
  };
}

/** The setlist with which songs were not played in the end. */
export function withSkipped(items: ServiceSongItem[], skipped: number[]): ServiceSongItem[] {
  return items.map(({ skipped: _before, ...item }, index) =>
    skipped.includes(index) ? { ...item, skipped: true } : item
  );
}

/** Adds the song chosen for the end, in place of the one chosen before if it was changed. */
export function withFinalSong(
  items: ServiceSongItem[],
  item: ServiceSongItem,
  replace: boolean
): ServiceSongItem[] {
  return [...(replace ? items.filter((i) => !i.final) : items), { ...item, final: true }];
}
