import { backupStore, isBackupId, listBackups } from '../lib/backup-store.mts';
import { getReadToken, readDocument, type ServiceAccount } from '../lib/firestore.mts';
import { isLeader, verifyFirebaseIdToken } from '../lib/push-auth.mts';

/**
 * Netlify Function (v2): the automatic copies, for approved leaders only. It never writes.
 *   GET            → { backups: ["2026-12-24T09:00:05Z", ...] }, newest first
 *   GET ?id=<copy> → that copy
 */
const APP_ORIGIN = 'https://ipc-ministerio-alabanza.web.app';
const ALLOWED_ORIGINS = new Set([
  APP_ORIGIN,
  'https://ipc-ministerio-alabanza.firebaseapp.com',
  'http://localhost:5173',
]);

export default async (req: Request) => {
  const origin = req.headers.get('origin') || '';
  const headers = {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.has(origin) ? origin : APP_ORIGIN,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization',
    'Cache-Control': 'private, no-store',
    Vary: 'Origin',
  };
  const fail = (status: number, error: string) => Response.json({ error }, { status, headers });

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'GET') return fail(405, 'Method not allowed');

  const saRaw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!saRaw) return fail(503, 'Not configured');

  try {
    const sa = JSON.parse(saRaw) as ServiceAccount;
    const uid = await verifyFirebaseIdToken(req.headers.get('authorization'), sa.project_id);
    if (!uid) return fail(401, 'Unauthorized');

    const token = await getReadToken(sa);
    const profile = await readDocument(sa.project_id, token, `users/${encodeURIComponent(uid)}`);
    const caller = {
      uid,
      role: String(profile?.role ?? ''),
      status: String(profile?.status ?? ''),
      name: '',
    };
    if (!isLeader(caller)) return fail(403, 'Forbidden');

    const id = new URL(req.url).searchParams.get('id');
    if (id === null) return Response.json({ backups: await listBackups() }, { headers });
    const copy = isBackupId(id) ? await backupStore().get(id) : null;
    if (copy === null) return fail(404, 'Not found');
    return new Response(copy, { headers: { ...headers, 'Content-Type': 'application/json' } });
  } catch (err) {
    console.error('backups:', err);
    return fail(500, 'Could not read the backups');
  }
};
