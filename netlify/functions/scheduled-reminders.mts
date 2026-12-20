import type { Config } from '@netlify/functions';

/**
 * Netlify Scheduled Function: runs every 15 minutes.
 * Checks Firestore `services` for any Sunday service or special event starting in ~1 hour
 * (between 0 and 75 minutes from now) with `autoNotifyEnabled !== false` and no `reminderSentAt`.
 * Sends an automatic FCM Push Notification with the setlist to all registered mobile devices
 * in that group, saves a copy in `notifications`, and marks `reminderSentAt` to avoid duplicates.
 */

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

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
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });
  if (!res.ok) throw new Error(`OAuth error: ${res.status}`);
  const data = (await res.json()) as { access_token: string };
  return data.access_token;
}

// Parse Firestore REST value helpers
function strVal(fields: Record<string, any> | undefined, key: string): string {
  return fields?.[key]?.stringValue ?? '';
}

function boolVal(fields: Record<string, any> | undefined, key: string, fallback = true): boolean {
  if (!fields || !(key in fields)) return fallback;
  return Boolean(fields[key]?.booleanValue);
}

function getServiceStartTimestamp(dateStr: string, timeStr: string, tzOffsetHours: number): number | null {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return null;
  const [hh, mm] = (timeStr || '10:00').split(':').map(Number);
  // Convert local church wall-clock time to UTC ms using configured offset (default -3 for Argentina/South America)
  return Date.UTC(y, m - 1, d, (hh || 10) - tzOffsetHours, mm || 0, 0);
}

export default async () => {
  const saRaw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!saRaw) {
    console.log('scheduled-reminders: FIREBASE_SERVICE_ACCOUNT_JSON not configured; skipping.');
    return;
  }

  const tzOffsetHours = Number(process.env.CHURCH_TZ_OFFSET_HOURS ?? -3);
  const sa = JSON.parse(saRaw) as ServiceAccount;
  const accessToken = await getGoogleAccessToken(sa);
  const baseFs = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents`;
  const authHeader = { Authorization: `Bearer ${accessToken}` };

  const [svcRes, songsRes, tokensRes, rehCfgRes, rehSongsRes] = await Promise.all([
    fetch(`${baseFs}/services?pageSize=200`, { headers: authHeader }),
    fetch(`${baseFs}/songs?pageSize=300`, { headers: authHeader }),
    fetch(`${baseFs}/pushTokens?pageSize=300`, { headers: authHeader }),
    fetch(`${baseFs}/rehearsalConfigs?pageSize=50`, { headers: authHeader }),
    fetch(`${baseFs}/rehearsalSongs?pageSize=200`, { headers: authHeader }),
  ]);

  if (!svcRes.ok) {
    console.error('Failed to read services:', svcRes.status);
    return;
  }

  const svcDocs = ((await svcRes.json()) as { documents?: Array<{ name: string; fields?: Record<string, any> }> })
    .documents || [];
  const songDocs = songsRes.ok
    ? ((await songsRes.json()) as { documents?: Array<{ fields?: Record<string, any> }> }).documents || []
    : [];
  const tokenDocs = tokensRes.ok
    ? ((await tokensRes.json()) as { documents?: Array<{ fields?: Record<string, any> }> }).documents || []
    : [];

  const songTitles = new Map<string, string>();
  for (const doc of songDocs) {
    const id = strVal(doc.fields, 'id');
    const title = strVal(doc.fields, 'title');
    if (id && title) songTitles.set(id, title);
  }

  const nowMs = Date.now();
  const fcmEndpoint = `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`;

  for (const doc of svcDocs) {
    const f = doc.fields;
    if (!f) continue;

    const autoEnabled = boolVal(f, 'autoNotifyEnabled', true);
    const reminderSentAt = strVal(f, 'reminderSentAt');
    if (!autoEnabled || reminderSentAt) continue;

    const dateStr = strVal(f, 'date');
    const timeStr = strVal(f, 'time') || '10:00';
    const startMs = getServiceStartTimestamp(dateStr, timeStr, tzOffsetHours);
    if (!startMs) continue;

    const minsUntil = (startMs - nowMs) / 60000;
    // Trigger automatic reminder ~1 hour before (window: 0 to 75 minutes before start)
    if (minsUntil < 0 || minsUntil > 75) continue;

    const groupId = strVal(f, 'groupId');
    const title = strVal(f, 'title') || 'Servicio de Alabanza';
    const itemsArr = (f.items?.arrayValue?.values as Array<{ mapValue?: { fields?: Record<string, any> } }>) || [];
    const setlistPreview = itemsArr
      .map((item) => {
        const sid = strVal(item.mapValue?.fields, 'songId');
        const key = strVal(item.mapValue?.fields, 'key');
        const name = songTitles.get(sid);
        return name ? `${name} (${key})` : null;
      })
      .filter(Boolean)
      .slice(0, 6)
      .join(' · ');

    const notifTitle = `⏰ En 1 hora: ${title} (${timeStr} hs)`;
    const notifBody = setlistPreview
      ? `Setlist: ${setlistPreview}`
      : 'Prepárate para el servicio. Abre la app para ver los acordes y servidores.';

    const matchingTokens = tokenDocs
      .map((t) => ({
        token: strVal(t.fields, 'token'),
        gId: strVal(t.fields, 'groupId'),
      }))
      .filter((t) => t.token.length > 20 && (!t.gId || t.gId === groupId))
      .map((t) => t.token);

    // 1. Send FCM push notifications to registered phones
    await Promise.allSettled(
      matchingTokens.map((token) =>
        fetch(fcmEndpoint, {
          method: 'POST',
          headers: { ...authHeader, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: {
              token,
              notification: { title: notifTitle, body: notifBody },
              webpush: {
                notification: {
                  title: notifTitle,
                  body: notifBody,
                  icon: 'https://ipc-ministerio-alabanza.web.app/ipc-logo.jpg',
                  badge: 'https://ipc-ministerio-alabanza.web.app/ipc-logo.jpg',
                },
                fcm_options: { link: 'https://ipc-ministerio-alabanza.web.app/' },
              },
            },
          }),
        })
      )
    );

    // 2. Write in-app notification record so it also shows in the bell
    const nowIso = new Date().toISOString();
    const notifId = `auto-${Date.now().toString(36)}`;
    await fetch(`${baseFs}/notifications?documentId=${notifId}`, {
      method: 'POST',
      headers: { ...authHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fields: {
          id: { stringValue: notifId },
          groupId: { stringValue: groupId || 'all' },
          title: { stringValue: notifTitle },
          body: { stringValue: notifBody },
          senderUid: { stringValue: 'system-scheduler' },
          senderName: { stringValue: 'Recordatorio Automático (1h antes)' },
          createdAt: { stringValue: nowIso },
        },
      }),
    });

    // 3. Stamp reminderSentAt on the service doc so it doesn't fire twice
    await fetch(`${doc.name}?updateMask.fieldPaths=reminderSentAt`, {
      method: 'PATCH',
      headers: { ...authHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fields: {
          reminderSentAt: { stringValue: nowIso },
        },
      }),
    });
  }

  // =========================================================================
  // PART 2: Automatic 2-hour-before Weekly Rehearsal Reminder (All Musicians + Leader)
  // =========================================================================
  const rehCfgDocs = rehCfgRes.ok
    ? ((await rehCfgRes.json()) as { documents?: Array<{ name: string; fields?: Record<string, any> }> })
        .documents || []
    : [];
  const rehSongDocs = rehSongsRes.ok
    ? ((await rehSongsRes.json()) as { documents?: Array<{ fields?: Record<string, any> }> })
        .documents || []
    : [];

  // Compute today's local date in church timezone
  const localNow = new Date(nowMs + tzOffsetHours * 3600_000);
  const localY = localNow.getUTCFullYear();
  const localM = localNow.getUTCMonth() + 1;
  const localD = localNow.getUTCDate();
  const localDow = localNow.getUTCDay();
  const todayLocalISO = `${localY}-${String(localM).padStart(2, '0')}-${String(localD).padStart(2, '0')}`;

  for (const cfgDoc of rehCfgDocs) {
    const f = cfgDoc.fields;
    if (!f) continue;
    const autoEnabled = boolVal(f, 'autoNotifyEnabled', true);
    if (!autoEnabled) continue;

    const groupId = strVal(f, 'groupId');
    const weekday = Number(f.weekday?.integerValue ?? f.weekday?.doubleValue ?? 6);
    const fixedTime = strVal(f, 'time') || '18:30';
    const overrideNewDate = strVal(f, 'overrideNewDate');
    const overrideNewTime = strVal(f, 'overrideNewTime');
    const overrideOrigDate = strVal(f, 'overrideOriginalDate');
    const lastSentDate = strVal(f, 'lastReminderForDate');

    // Determine if today is the effective rehearsal date
    let effectiveDate = '';
    let effectiveTime = fixedTime;

    if (overrideNewDate && overrideNewDate >= todayLocalISO) {
      effectiveDate = overrideNewDate;
      effectiveTime = overrideNewTime || fixedTime;
    } else if (weekday === localDow && overrideOrigDate !== todayLocalISO) {
      effectiveDate = todayLocalISO;
      effectiveTime = fixedTime;
    }

    if (!effectiveDate || effectiveDate !== todayLocalISO || lastSentDate === effectiveDate) {
      continue;
    }

    const startMs = getServiceStartTimestamp(effectiveDate, effectiveTime, tzOffsetHours);
    if (!startMs) continue;

    const minsUntil = (startMs - nowMs) / 60000;
    // Trigger ~2 hours before rehearsal (window: 0 to 135 minutes before start)
    if (minsUntil < 0 || minsUntil > 135) continue;

    // Check active new songs to study for this group
    const newSongsToStudy = rehSongDocs
      .filter(
        (rs) =>
          strVal(rs.fields, 'groupId') === groupId &&
          strVal(rs.fields, 'status') === 'studying' &&
          strVal(rs.fields, 'kind') === 'new_song'
      )
      .map((rs) => `${strVal(rs.fields, 'title')} (${strVal(rs.fields, 'suggestedKey')})`)
      .filter(Boolean);

    const notifTitle = `Hoy tenemos ensayo (${effectiveTime} hs) — ¡No faltes!`;
    const notifBody =
      newSongsToStudy.length > 0
        ? `Recuerda no faltar hoy. Canción nueva para estudiar en casa y traer aprendida: ${newSongsToStudy.join(', ')}.`
        : `Hoy tenemos ensayo de alabanza a las ${effectiveTime} hs. ¡No faltes, te esperamos puntual!`;

    const allGroupTokens = tokenDocs
      .map((t) => ({
        token: strVal(t.fields, 'token'),
        gId: strVal(t.fields, 'groupId'),
      }))
      .filter((t) => t.token.length > 20 && (!t.gId || t.gId === groupId))
      .map((t) => t.token);

    await Promise.allSettled(
      allGroupTokens.map((token) =>
        fetch(fcmEndpoint, {
          method: 'POST',
          headers: { ...authHeader, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: {
              token,
              notification: { title: notifTitle, body: notifBody },
              webpush: {
                notification: {
                  title: notifTitle,
                  body: notifBody,
                  icon: 'https://ipc-ministerio-alabanza.web.app/ipc-logo.jpg',
                  badge: 'https://ipc-ministerio-alabanza.web.app/ipc-logo.jpg',
                },
                fcm_options: { link: 'https://ipc-ministerio-alabanza.web.app/' },
              },
            },
          }),
        })
      )
    );

    const nowIso = new Date().toISOString();
    const notifId = `reh-${Date.now().toString(36)}`;
    await fetch(`${baseFs}/notifications?documentId=${notifId}`, {
      method: 'POST',
      headers: { ...authHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fields: {
          id: { stringValue: notifId },
          groupId: { stringValue: groupId || 'all' },
          title: { stringValue: notifTitle },
          body: { stringValue: notifBody },
          senderUid: { stringValue: 'system-scheduler' },
          senderName: { stringValue: 'Recordatorio de Ensayo (2h antes)' },
          createdAt: { stringValue: nowIso },
        },
      }),
    });

    await fetch(`${cfgDoc.name}?updateMask.fieldPaths=lastReminderForDate`, {
      method: 'PATCH',
      headers: { ...authHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fields: {
          lastReminderForDate: { stringValue: effectiveDate },
        },
      }),
    });
  }
};

export const config: Config = {
  schedule: '*/15 * * * *',
};
