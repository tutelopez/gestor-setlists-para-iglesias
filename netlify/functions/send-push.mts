/**
 * Netlify Function (v2): Sends targeted background FCM Push Notifications to registered devices.
 * Supports audience resolution on the backend ('all' | 'leaders' | 'uids'), category preference checks,
 * and automatic Quiet Hours enforcement via Firestore REST API + pure Web Crypto OAuth2.
 * Callers must send their Firebase ID token (`Authorization: Bearer <token>`).
 */

import {
  canSendPush,
  isLeader,
  verifyFirebaseIdToken,
  type Audience,
  type Caller,
} from '../lib/push-auth.mts';
import { withinPushLimit } from '../lib/push-limit.mts';

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

const CATEGORY_TO_PREF_FIELD: Record<string, string> = {
  leader_decline: 'leaderDeclineAlerts',
  leader_access_request: 'leaderAccessRequests',
  leader_new_proposal: 'leaderNewProposals',
  leader_summary: 'leaderPreSummary',
  musician_assigned: 'musicianAssignment',
  musician_proposal_feedback: 'musicianProposalFeedback',
  musician_pending_nudge: 'musicianPendingNudge',
  all_setlist_published: 'allSetlistPublished',
  all_rehearsal_override: 'allRehearsalOverride',
  all_new_study_song: 'allNewStudySong',
  all_live_stage: 'allLiveStage',
  all_weekly_song_updated: 'allWeeklySongUpdated',
};

function base64UrlEncode(input: Uint8Array | string): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function getGoogleAccessToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: sa.client_email,
      scope:
        'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  );

  const pemBody = sa.private_key
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const derBytes = Uint8Array.from(atob(pemBody), (c) => c.charCodeAt(0));

  const cryptoKey = await crypto.subtle.importKey(
    'pkcs8',
    derBytes,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    new TextEncoder().encode(`${header}.${claim}`)
  );

  const jwt = `${header}.${claim}.${base64UrlEncode(new Uint8Array(signature))}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });

  if (!tokenRes.ok) {
    throw new Error(`OAuth token error: ${tokenRes.status}`);
  }
  const data = (await tokenRes.json()) as { access_token: string };
  return data.access_token;
}

function strVal(fields: Record<string, any> | undefined, key: string): string {
  return fields?.[key]?.stringValue ?? '';
}

function boolVal(fields: Record<string, any> | undefined, key: string, fallback = true): boolean {
  if (!fields || !(key in fields)) return fallback;
  return Boolean(fields[key]?.booleanValue);
}

function strListVal(fields: Record<string, any> | undefined, key: string): string[] {
  const vals = fields?.[key]?.arrayValue?.values;
  if (!Array.isArray(vals)) return [];
  return vals.map((v: any) => v?.stringValue ?? '').filter(Boolean);
}

function parseHhMmToMinutes(hhmm: string, fallback: number): number {
  const [h, m] = (hhmm || '').split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return fallback;
  return h * 60 + m;
}

function isQuietHoursNow(
  prefsFields: Record<string, any> | undefined,
  tzOffsetHours: number
): boolean {
  const enabled = boolVal(prefsFields, 'quietHoursEnabled', true);
  if (!enabled) return false;
  const startMins = parseHhMmToMinutes(strVal(prefsFields, 'quietStart') || '23:00', 23 * 60);
  const endMins = parseHhMmToMinutes(strVal(prefsFields, 'quietEnd') || '08:00', 8 * 60);

  const localNow = new Date(Date.now() + tzOffsetHours * 3600_000);
  const curMins = localNow.getUTCHours() * 60 + localNow.getUTCMinutes();

  if (startMins === endMins) return false;
  if (startMins > endMins) {
    return curMins >= startMins || curMins < endMins;
  }
  return curMins >= startMins && curMins < endMins;
}

const ALLOWED_ORIGINS = new Set([
  'https://ipc-ministerio-alabanza.web.app',
  'https://ipc-ministerio-alabanza.firebaseapp.com',
  'https://ipc-setlists-iglesia.netlify.app',
  'http://localhost:5173',
]);

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') || '';
  const allowOrigin = ALLOWED_ORIGINS.has(origin)
    ? origin
    : 'https://ipc-ministerio-alabanza.web.app';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  };
}

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** The leaders' phones only show what the profile says, not a text chosen by a stranger. */
function joinRequestBody(caller: Caller, instrument: string): string {
  const as = caller.role === 'admin' ? 'Líder' : instrument || 'Músico';
  return `${caller.name || 'Alguien'} (${as}) solicitó acceso al ministerio.`;
}

/** Notifications may only open the app itself. */
function safeLink(url: string | undefined): string {
  try {
    if (url && ALLOWED_ORIGINS.has(new URL(url).origin)) return url;
  } catch {
    // fall through to the app's home
  }
  return 'https://ipc-ministerio-alabanza.web.app/';
}

export default async (req: Request) => {
  const headers = corsHeaders(req);

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers });
  }

  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405, headers });
  }

  let body: {
    title?: string;
    body?: string;
    targetAudience?: Audience;
    groupId?: string;
    targetUids?: string[];
    excludeUid?: string;
    category?: string;
    bypassQuietHours?: boolean;
    url?: string;
  };
  try {
    body = await req.json();
    if (!body || typeof body !== 'object') throw new Error('Not an object');
  } catch {
    return Response.json({ error: 'Invalid JSON' }, { status: 400, headers });
  }

  let title = text(body.title).slice(0, 120);
  let message = text(body.body).slice(0, 600);
  const url = safeLink(text(body.url));
  const targetAudience = body.targetAudience;
  const groupId = text(body.groupId) || 'all';
  const targetUids = Array.isArray(body.targetUids) ? body.targetUids.filter(Boolean) : [];
  const excludeUid = text(body.excludeUid);
  const category = text(body.category) || 'manual';

  if (!title || !message) {
    return Response.json({ error: 'Missing title or body' }, { status: 400, headers });
  }

  const saRaw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!saRaw) {
    return Response.json(
      {
        ok: true,
        mode: 'in-app-only',
        dispatched: 0,
        reason: 'FIREBASE_SERVICE_ACCOUNT_JSON not configured',
      },
      { headers }
    );
  }

  try {
    const tzOffsetHours = Number(process.env.CHURCH_TZ_OFFSET_HOURS ?? -3);
    const sa = JSON.parse(saRaw) as ServiceAccount;

    const callerUid = await verifyFirebaseIdToken(req.headers.get('authorization'), sa.project_id);
    if (!callerUid) {
      return Response.json({ error: 'Unauthorized' }, { status: 401, headers });
    }

    const accessToken = await getGoogleAccessToken(sa);
    const baseFs = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents`;
    const authHeader = { Authorization: `Bearer ${accessToken}` };

    const callerRes = await fetch(`${baseFs}/users/${encodeURIComponent(callerUid)}`, {
      headers: authHeader,
    });
    if (!callerRes.ok && callerRes.status !== 404) {
      throw new Error(`Caller profile error: ${callerRes.status}`);
    }
    const callerDoc = callerRes.ok
      ? ((await callerRes.json()) as { fields?: Record<string, any> })
      : {};
    const caller = {
      uid: callerUid,
      role: strVal(callerDoc.fields, 'role'),
      status: strVal(callerDoc.fields, 'status'),
      name: strVal(callerDoc.fields, 'displayName').slice(0, 100),
    };
    if (!canSendPush(caller, category, targetAudience)) {
      return Response.json({ error: 'Forbidden' }, { status: 403, headers });
    }
    if (!(await withinPushLimit(sa.project_id, accessToken, caller))) {
      return Response.json({ error: 'Too many notifications' }, { status: 429, headers });
    }
    if (category === 'leader_access_request') {
      title = 'Nueva solicitud de ingreso';
      message = joinRequestBody(caller, strVal(callerDoc.fields, 'instrument').slice(0, 100));
    }
    const bypassQuietHours =
      isLeader(caller) &&
      Boolean(body.bypassQuietHours || category === 'manual' || category === 'all_live_stage');

    // 1. Check Group Notification Preferences & Quiet Hours if groupId is specified
    if (groupId && groupId !== 'all') {
      const prefRes = await fetch(`${baseFs}/notificationPrefs/${encodeURIComponent(groupId)}`, {
        headers: authHeader,
      });
      if (prefRes.ok) {
        const prefDoc = (await prefRes.json()) as { fields?: Record<string, any> };
        const prefField = CATEGORY_TO_PREF_FIELD[category];
        if (prefField && !boolVal(prefDoc.fields, prefField, true)) {
          return Response.json(
            { ok: true, mode: 'muted-by-prefs', dispatched: 0 },
            { headers }
          );
        }
        if (!bypassQuietHours && isQuietHoursNow(prefDoc.fields, tzOffsetHours)) {
          return Response.json(
            { ok: true, mode: 'quiet-hours', dispatched: 0 },
            { headers }
          );
        }
      } else if (!bypassQuietHours && isQuietHoursNow(undefined, tzOffsetHours)) {
        return Response.json({ ok: true, mode: 'quiet-hours', dispatched: 0 }, { headers });
      }
    }

    // 2. Resolve recipient FCM tokens on the server when targetAudience is given
    const tokenSet = new Set<string>();

    if (targetAudience) {
      const [tokensRes, usersRes] = await Promise.all([
        fetch(`${baseFs}/pushTokens?pageSize=300`, { headers: authHeader }),
        targetAudience === 'leaders'
          ? fetch(`${baseFs}/users?pageSize=300`, { headers: authHeader })
          : Promise.resolve(null),
      ]);

      const tokenDocs =
        tokensRes && tokensRes.ok
          ? ((await tokensRes.json()) as { documents?: Array<{ fields?: Record<string, any> }> })
              .documents || []
          : [];

      let leaderUidSet = new Set<string>();
      if (targetAudience === 'leaders' && usersRes && usersRes.ok) {
        const userDocs =
          ((await usersRes.json()) as { documents?: Array<{ fields?: Record<string, any> }> })
            .documents || [];
        for (const u of userDocs) {
          const uid = strVal(u.fields, 'uid');
          const role = strVal(u.fields, 'role');
          const status = strVal(u.fields, 'status');
          const gIds = strListVal(u.fields, 'groupIds');
          if (status !== 'approved' || !uid) continue;
          if (role === 'superadmin') {
            leaderUidSet.add(uid);
          } else if (role === 'admin' && (groupId === 'all' || gIds.length === 0 || gIds.includes(groupId))) {
            leaderUidSet.add(uid);
          }
        }
      }

      const targetUidSet = new Set<string>(targetUids);

      for (const tDoc of tokenDocs) {
        const tok = strVal(tDoc.fields, 'token');
        const uid = strVal(tDoc.fields, 'uid');
        const gId = strVal(tDoc.fields, 'groupId');
        if (!tok || tok.length <= 20) continue;
        if (excludeUid && uid === excludeUid) continue;

        if (targetAudience === 'leaders') {
          if (leaderUidSet.has(uid)) tokenSet.add(tok);
        } else if (targetAudience === 'uids') {
          if (targetUidSet.has(uid)) tokenSet.add(tok);
        } else if (targetAudience === 'all') {
          if (groupId === 'all' || !gId || gId === groupId) tokenSet.add(tok);
        }
      }
    }

    const finalTokens = Array.from(tokenSet);
    if (finalTokens.length === 0) {
      return Response.json(
        { ok: true, mode: 'in-app-only', dispatched: 0, reason: 'No matching FCM tokens' },
        { headers }
      );
    }

    const endpoint = `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`;
    const results = await Promise.allSettled(
      finalTokens.slice(0, 200).map((token) =>
        fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            message: {
              token,
              notification: { title, body: message },
              webpush: {
                notification: {
                  title,
                  body: message,
                  icon: 'https://ipc-ministerio-alabanza.web.app/logo-192.png',
                  badge: 'https://ipc-ministerio-alabanza.web.app/badge-96.png',
                },
                fcm_options: { link: url },
              },
            },
          }),
        })
      )
    );

    const dispatched = results.filter((r) => r.status === 'fulfilled' && r.value.ok).length;
    return Response.json(
      { ok: true, mode: 'fcm', dispatched, total: finalTokens.length },
      { headers }
    );
  } catch (err) {
    console.error('send-push:', err);
    return Response.json({ ok: false, error: 'FCM dispatch failed' }, { status: 500, headers });
  }
};
