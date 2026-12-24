/**
 * The copies live in Netlify Blobs, outside Firebase: what is deleted there stays here. They have
 * no public address; only this site's functions read them.
 */

import { getStore } from '@netlify/blobs';

const HOUR = 3600_000;
const DAY = 24 * HOUR;
/** Every copy is kept this long, then the last one of each day, then the last one of each month. */
const KEEP_ALL = 7 * DAY;
const KEEP_DAILY = 30 * DAY;
const KEEP_MONTHLY = 365 * DAY;

/** The moment of the copy, e.g. "2026-12-24T09:00:05Z", so they sort by date. */
const ID = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

export const isBackupId = (id: string) => ID.test(id);
export const backupId = (date: Date) => date.toISOString().replace(/\.\d+Z$/, 'Z');
export const backupStore = () => getStore({ name: 'backups', consistency: 'strong' });

/** Newest first. */
export async function listBackups(store = backupStore()): Promise<string[]> {
  const { blobs } = await store.list();
  return blobs
    .map((b) => b.key)
    .filter(isBackupId)
    .sort()
    .reverse();
}

/** The copies that are no longer needed. */
export function expiredBackups(ids: string[], now: number): string[] {
  const kept = new Set<string>();
  return [...ids]
    .sort()
    .reverse()
    .filter((id) => {
      const age = now - Date.parse(id);
      if (age <= KEEP_ALL) return false;
      // Months and days are counted in UTC; which copy of the day stays is not important
      const period = age <= KEEP_DAILY ? id.slice(0, 10) : id.slice(0, 7);
      if (age > KEEP_MONTHLY || kept.has(period)) return true;
      kept.add(period);
      return false;
    });
}
