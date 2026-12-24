import type { Config } from '@netlify/functions';
import { backupId, backupStore, expiredBackups, listBackups } from '../lib/backup-store.mts';
import { getReadToken, readCollection, type ServiceAccount } from '../lib/firestore.mts';

/**
 * Netlify Scheduled Function: every 6 hours, saves a copy of the repertoire, the setlists and the
 * rehearsals. Leaders recover from them in Líder → Respaldo e importación.
 *
 * Accounts, emails, devices, personal notes and the dates someone can't serve are left out: the
 * copies hold only what every leader already sees. It has the format of the JSON the app exports.
 */
const COLLECTIONS = [
  'groups',
  'songs',
  'services',
  'proposals',
  'rehearsalConfigs',
  'rehearsalSongs',
  'songEdits',
] as const;

export default async () => {
  const saRaw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!saRaw) {
    console.log('scheduled-backup: FIREBASE_SERVICE_ACCOUNT_JSON not configured; skipping.');
    return;
  }
  const sa = JSON.parse(saRaw) as ServiceAccount;
  const token = await getReadToken(sa);
  const now = new Date();

  // If one collection can't be read, nothing is saved: half a copy would look like a whole one.
  const data = await Promise.all(COLLECTIONS.map((c) => readCollection(sa.project_id, token, c)));
  const store = backupStore();
  await store.setJSON(backupId(now), {
    version: '1.1',
    exportedAt: now.toISOString(),
    ...Object.fromEntries(COLLECTIONS.map((c, i) => [c, data[i]])),
  });

  // Only after a new copy is safe, so if this stops working the old ones stay.
  for (const id of expiredBackups(await listBackups(store), now.getTime())) await store.delete(id);
  console.log(`scheduled-backup: ${COLLECTIONS.map((c, i) => `${c} ${data[i].length}`).join(', ')}`);
};

export const config: Config = {
  schedule: '0 */6 * * *',
};
