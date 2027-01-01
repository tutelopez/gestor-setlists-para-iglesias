import type { Config } from '@netlify/functions';
import { rehearsalAfter } from '../../src/lib/dates.ts';
import { hearsGroup, receivesLeaderNotices } from '../../src/lib/members.ts';
import { closeForgottenServices } from '../lib/close-services.mts';
import { queryRange, readDocument, type RawDocument } from '../lib/firestore.mts';
import { readDevices, sendToDevices, type Device } from '../lib/push-devices.mts';
import { warmupRecipients } from '../../src/lib/vocals.ts';
import { noticeUrl } from '../../src/lib/whatsapp.ts';
import type { UserRole } from '../../src/types';

/**
 * Netlify Scheduled Function: runs every 15 minutes.
 * Handles 5 automatic push reminder flows while respecting per-group Quiet Hours & Preferences:
 *  1) 1h-before Sunday Service / Special Event reminder (All members)
 *  1b) 1h-before vocal warm-up reminder (Only the singers of that service)
 *  2) 2h-before Rehearsal reminder + study new songs alert (All members + Leader)
 *  3) 24h-before Pre-Service & Pre-Rehearsal confirmation summary (Leaders only)
 *  4) 48h-before Pending confirmation nudge (Only assigned musicians who haven't confirmed yet)
 * It also closes the services that no leader closed, without any push.
 *
 * Each document read counts toward the free daily quota of Firestore, 96 runs a day: a run reads
 * only the nearby services, and the people, devices and songs once there is something to send.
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

function mapFields(fields: Record<string, any> | undefined, key: string): Record<string, any> {
  return fields?.[key]?.mapValue?.fields ?? {};
}

function getServiceStartTimestamp(
  dateStr: string,
  timeStr: string,
  tzOffsetHours: number
): number | null {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return null;
  const [hh, mm] = (timeStr || '10:00').split(':').map(Number);
  return Date.UTC(y, m - 1, d, (hh || 10) - tzOffsetHours, mm || 0, 0);
}

function parseHhMmToMinutes(hhmm: string, fallback: number): number {
  const [h, m] = (hhmm || '').split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return fallback;
  return h * 60 + m;
}

function isQuietHoursNow(
  prefsFields: Record<string, any> | undefined,
  localNow: Date
): boolean {
  const enabled = boolVal(prefsFields, 'quietHoursEnabled', true);
  if (!enabled) return false;
  const startMins = parseHhMmToMinutes(strVal(prefsFields, 'quietStart') || '23:00', 23 * 60);
  const endMins = parseHhMmToMinutes(strVal(prefsFields, 'quietEnd') || '08:00', 8 * 60);
  const curMins = localNow.getUTCHours() * 60 + localNow.getUTCMinutes();
  if (startMins === endMins) return false;
  if (startMins > endMins) return curMins >= startMins || curMins < endMins;
  return curMins >= startMins && curMins < endMins;
}

/** Records that a reminder went out, so the next run doesn't send it again. */
async function markSent(
  authHeader: Record<string, string>,
  docName: string,
  field: string,
  value: string
) {
  const res = await fetch(
    `https://firestore.googleapis.com/v1/${docName}?updateMask.fieldPaths=${field}`,
    {
      method: 'PATCH',
      headers: { ...authHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: { [field]: { stringValue: value } } }),
    }
  );
  if (!res.ok) console.error(`Failed to save ${field} on ${docName}:`, res.status);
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

  const nowMs = Date.now();
  const localNow = new Date(nowMs + tzOffsetHours * 3600_000);
  const dayFromNow = (days: number) =>
    new Date(localNow.getTime() + days * 86400_000).toISOString().slice(0, 10);

  let svcDocs: RawDocument[];
  let rehCfgRes: Response;
  let prefsRes: Response;
  try {
    // The earliest notice goes out 50 hours before, and closing looks back 24. An event of
    // several days closes after its last one, however long ago it started.
    const [near, ending, ...rest] = await Promise.all([
      queryRange(sa.project_id, accessToken, 'services', 'date', dayFromNow(-2), dayFromNow(4)),
      queryRange(sa.project_id, accessToken, 'services', 'endDate', dayFromNow(-2), dayFromNow(4)),
      fetch(`${baseFs}/rehearsalConfigs?pageSize=50`, { headers: authHeader }),
      fetch(`${baseFs}/notificationPrefs?pageSize=50`, { headers: authHeader }),
    ]);
    svcDocs = [...new Map([...near, ...ending].map((doc) => [doc.name, doc])).values()];
    [rehCfgRes, prefsRes] = rest;
  } catch (err) {
    console.error('Failed to read data:', err);
    return;
  }

  const prefDocs = prefsRes.ok
    ? ((await prefsRes.json()) as { documents?: Array<{ fields?: Record<string, any> }> })
        .documents || []
    : [];

  const prefsByGroup = new Map<string, Record<string, any>>();
  for (const pd of prefDocs) {
    const gid = strVal(pd.fields, 'groupId');
    if (gid && pd.fields) prefsByGroup.set(gid, pd.fields);
  }

  const readAudience = async () => {
    const [usersRes, devices] = await Promise.all([
      fetch(`${baseFs}/users?pageSize=300`, { headers: authHeader }),
      readDevices(baseFs, authHeader),
    ]);
    if (!usersRes.ok) throw new Error(`Users error: ${usersRes.status}`);
    const userDocs =
      ((await usersRes.json()) as { documents?: Array<{ fields?: Record<string, any> }> })
        .documents || [];
    const approvedUsers = userDocs
      .map((u) => ({
        uid: strVal(u.fields, 'uid'),
        displayName: strVal(u.fields, 'displayName'),
        role: (strVal(u.fields, 'role') || 'musician') as UserRole,
        status: strVal(u.fields, 'status'),
        instrument: strVal(u.fields, 'instrument'),
        groupIds: strListVal(u.fields, 'groupIds'),
      }))
      .filter((u) => u.uid && u.status === 'approved');

    const devicesOf = (uids: string[]): Device[] => {
      const set = new Set(uids);
      // Everything sent from here is a reminder, which a silenced device does not want
      return devices.filter((d) => set.has(d.uid) && !d.muted);
    };
    return {
      approvedUsers,
      devicesOf,
      leaderDevices: (groupId: string): Device[] =>
        devicesOf(
          approvedUsers.filter((u) => receivesLeaderNotices(u, groupId || 'all')).map((u) => u.uid)
        ),
      // Who is in a group is in the profiles. The group saved with a device is only the one that
      // was open when its notifications were turned on.
      groupDevices: (groupId: string): Device[] =>
        devicesOf(
          approvedUsers.filter((u) => hearsGroup(u, groupId || 'all')).map((u) => u.uid)
        ),
    };
  };
  let audienceRead: Promise<Awaited<ReturnType<typeof readAudience>> | null> | undefined;
  /** The people and their devices, read once per run and only if something is due. */
  const audience = () =>
    (audienceRead ??= readAudience().catch((err) => {
      console.error('Failed to read the people or their devices:', err);
      return null;
    }));

  const songTitles = new Map<string, string>();
  const readTitles = async (ids: string[]) => {
    const missing = [...new Set(ids)].filter((id) => id && !songTitles.has(id));
    await Promise.all(
      missing.map(async (id) => {
        const song = await readDocument(
          sa.project_id,
          accessToken,
          `songs/${encodeURIComponent(id)}`
        ).catch((err) => console.error(err)); // The reminder goes out without that title
        if (song?.title) songTitles.set(id, String(song.title));
      })
    );
  };

  const notify = (to: Device[], title: string, body: string, serviceId?: string) =>
    sendToDevices(sa.project_id, authHeader, to, { title, body, link: noticeUrl(serviceId) });

  await closeForgottenServices(
    sa.project_id,
    accessToken,
    svcDocs,
    (date, time) => getServiceStartTimestamp(date, time, tzOffsetHours),
    nowMs
  ).catch((err) => console.error('Failed to close services:', err));

  // =========================================================================
  // PART 1: SERVICES (1h-before all-team, 24h-before leader summary, 48h-before pending musician nudge)
  // =========================================================================
  for (const doc of svcDocs) {
    const f = doc.fields;
    if (!f) continue;

    const groupId = strVal(f, 'groupId');
    const groupPrefs = prefsByGroup.get(groupId);
    const inQuietHours = isQuietHoursNow(groupPrefs, localNow);

    const dateStr = strVal(f, 'date');
    const timeStr = strVal(f, 'time') || '10:00';
    const startMs = getServiceStartTimestamp(dateStr, timeStr, tzOffsetHours);
    if (!startMs) continue;

    const minsUntil = (startMs - nowMs) / 60000;
    const serviceId = strVal(f, 'id');
    const title = strVal(f, 'title') || 'Servicio de Alabanza';
    const crewMap = mapFields(f, 'crew');
    const confMap = mapFields(f, 'crewConfirmations');

    // --- 1A) 1-hour-before Service Setlist Reminder (All team) ---
    const autoEnabled = boolVal(f, 'autoNotifyEnabled', true);
    const reminderSentAt = strVal(f, 'reminderSentAt');
    if (autoEnabled && !reminderSentAt && !inQuietHours && minsUntil >= 0 && minsUntil <= 75) {
      const itemsArr =
        (f.items?.arrayValue?.values as Array<{ mapValue?: { fields?: Record<string, any> } }>) ||
        [];
      const people = await audience();
      if (!people) return; // Marked as sent, it would reach no one: the next run tries again
      await readTitles(itemsArr.map((item) => strVal(item.mapValue?.fields, 'songId')));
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

      const notifTitle = `En 1 hora: ${title} (${timeStr} hs)`;
      const notifBody = setlistPreview
        ? `Setlist: ${setlistPreview}`
        : 'Prepárate para el servicio. Abre la app para ver los acordes y servidores.';

      await notify(people.groupDevices(groupId), notifTitle, notifBody, serviceId);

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
            targetAudience: { stringValue: 'all' },
            category: { stringValue: 'service_1h' },
            serviceId: { stringValue: serviceId },
            createdAt: { stringValue: nowIso },
          },
        }),
      });

      await markSent(authHeader, doc.name, 'reminderSentAt', nowIso);
    }

    // --- 1A-bis) 1-hour-before vocal warm-up (Only the singers of this service) ---
    const warmupEnabled = boolVal(groupPrefs, 'musicianVocalWarmup', true);
    if (
      autoEnabled &&
      warmupEnabled &&
      !strVal(f, 'vocalWarmupSentAt') &&
      !inQuietHours &&
      minsUntil >= 30 &&
      minsUntil <= 75
    ) {
      const items = ((f.items?.arrayValue?.values as any[]) || []).map((item) => ({
        songId: strVal(item.mapValue?.fields, 'songId'),
        key: strVal(item.mapValue?.fields, 'key'),
        leadVocal: strVal(item.mapValue?.fields, 'leadVocal'),
      }));
      const people = await audience();
      if (!people) return;
      const singers = warmupRecipients(
        {
          crew: Object.fromEntries(
            Object.keys(crewMap).map((role) => [role, strVal(crewMap, role)])
          ),
          crewConfirmations: Object.fromEntries(
            Object.keys(confMap).map((role) => [role, strVal(confMap, role)])
          ),
          leadVocals: items.map((i) => i.leadVocal).filter(Boolean),
        },
        people.approvedUsers.filter(
          (u) => u.groupIds.length === 0 || u.groupIds.includes(groupId)
        )
      ).map((u) => u.uid);

      if (singers.length > 0) {
        await readTitles(items.filter((i) => i.leadVocal).map((i) => i.songId));
        const leads = items
          .filter((i) => i.leadVocal && songTitles.has(i.songId))
          .map((i) => `${i.leadVocal}: ${songTitles.get(i.songId)} (${i.key})`)
          .slice(0, 8)
          .join(' · ');
        const notifTitle = `Hora de calentar la voz · ${title} (${timeStr} hs)`;
        const notifBody = `Falta 1 hora para el servicio. Tómate unos minutos para calentar la voz.${
          leads ? ` ${leads}` : ''
        }`.slice(0, 600);

        await notify(people.devicesOf(singers), notifTitle, notifBody, serviceId);

        const nowIso = new Date().toISOString();
        const notifId = `voz-${Date.now().toString(36)}`;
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
              senderName: { stringValue: 'Recordatorio para las voces (1h antes)' },
              targetAudience: { stringValue: 'uids' },
              targetUids: {
                arrayValue: { values: singers.map((uid) => ({ stringValue: uid })) },
              },
              category: { stringValue: 'musician_vocal_warmup' },
              serviceId: { stringValue: serviceId },
              createdAt: { stringValue: nowIso },
            },
          }),
        });
        await markSent(authHeader, doc.name, 'vocalWarmupSentAt', nowIso);
      }
    }

    // --- 1B) ~24h-before Pre-Service Confirmation Summary (Leaders only) ---
    const leaderSummarySentAt = strVal(f, 'leaderSummarySentAt');
    const leaderSummaryEnabled = boolVal(groupPrefs, 'leaderPreSummary', true);
    if (
      leaderSummaryEnabled &&
      !leaderSummarySentAt &&
      !inQuietHours &&
      minsUntil >= 960 &&
      minsUntil <= 1560
    ) {
      const assignedRoles = Object.entries(crewMap)
        .map(([role, v]) => ({ role, person: (v?.stringValue ?? '').trim() }))
        .filter((x) => x.person && x.person !== '—');

      if (assignedRoles.length > 0) {
        const people = await audience();
        if (!people) return;
        let confirmed = 0;
        let declined = 0;
        let pending = 0;
        for (const r of assignedRoles) {
          const st = strVal(confMap, r.role);
          if (st === 'confirmed') confirmed++;
          else if (st === 'declined') declined++;
          else pending++;
        }

        const notifTitle = `Resumen de equipo para mañana (${title})`;
        const notifBody = `Estado de servidores: ${confirmed} confirmados, ${declined} no pueden y ${pending} sin responder.`;

        await notify(people.leaderDevices(groupId), notifTitle, notifBody, serviceId);

        const nowIso = new Date().toISOString();
        const notifId = `lsum-${Date.now().toString(36)}`;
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
              senderName: { stringValue: 'Resumen Automático al Líder (24h)' },
              targetAudience: { stringValue: 'leaders' },
              category: { stringValue: 'leader_summary' },
              serviceId: { stringValue: serviceId },
              createdAt: { stringValue: nowIso },
            },
          }),
        });

        await markSent(authHeader, doc.name, 'leaderSummarySentAt', nowIso);
      }
    }

    // --- 1C) ~48h-before Pending Confirmation Nudge (Only assigned unconfirmed musicians) ---
    const pendingNudgeSentAt = strVal(f, 'pendingNudgeSentAt');
    const pendingNudgeEnabled = boolVal(groupPrefs, 'musicianPendingNudge', true);
    if (
      pendingNudgeEnabled &&
      !pendingNudgeSentAt &&
      !inQuietHours &&
      minsUntil >= 2160 &&
      minsUntil <= 3000
    ) {
      const unconfirmedRoles = Object.entries(crewMap)
        .map(([role, v]) => ({
          role,
          person: (v?.stringValue ?? '').trim(),
          status: strVal(confMap, role) || 'pending',
        }))
        .filter((x) => x.person && x.person !== '—' && x.status === 'pending');

      const people = await audience();
      if (!people) return;
      const matchedUids = new Set<string>();
      for (const ur of unconfirmedRoles) {
        const lowerPerson = ur.person.toLowerCase();
        for (const u of people.approvedUsers) {
          const firstName = u.displayName.toLowerCase().split(' ')[0];
          if (
            (firstName && lowerPerson.includes(firstName)) ||
            (u.instrument &&
              u.instrument.toLowerCase() === ur.role.toLowerCase() &&
              (u.groupIds.length === 0 || u.groupIds.includes(groupId)))
          ) {
            matchedUids.add(u.uid);
          }
        }
      }

      const targetUidList = Array.from(matchedUids);
      const nowIso = new Date().toISOString();

      if (targetUidList.length > 0) {
        const notifTitle = `Confirmación pendiente · ${title} (${dateStr})`;
        const notifBody =
          'Estás asignado para servir este fin de semana y aún no confirmaste. Abre la app y toca Sí, voy o No puedo.';

        await notify(people.devicesOf(targetUidList), notifTitle, notifBody, serviceId);

        const notifId = `nudg-${Date.now().toString(36)}`;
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
              senderName: { stringValue: 'Recordatorio de Confirmación (48h)' },
              targetAudience: { stringValue: 'uids' },
              targetUids: {
                arrayValue: { values: targetUidList.map((uid) => ({ stringValue: uid })) },
              },
              category: { stringValue: 'musician_pending_nudge' },
              serviceId: { stringValue: serviceId },
              createdAt: { stringValue: nowIso },
            },
          }),
        });
      }

      await markSent(authHeader, doc.name, 'pendingNudgeSentAt', nowIso);
    }
  }

  // =========================================================================
  // PART 2: REHEARSALS (2h-before all-team + 24h-before leader attendance summary)
  // =========================================================================
  const rehCfgDocs = rehCfgRes.ok
    ? ((await rehCfgRes.json()) as {
        documents?: Array<{ name: string; fields?: Record<string, any> }>;
      }).documents || []
    : [];

  const localY = localNow.getUTCFullYear();
  const localM = localNow.getUTCMonth() + 1;
  const localD = localNow.getUTCDate();
  const localDow = localNow.getUTCDay();
  const todayLocalISO = `${localY}-${String(localM).padStart(2, '0')}-${String(localD).padStart(2, '0')}`;

  // Tomorrow in local church timezone (for 24h-before rehearsal leader summary)
  const tomorrowLocal = new Date(localNow.getTime() + 86400_000);
  const tomorrowISO = `${tomorrowLocal.getUTCFullYear()}-${String(
    tomorrowLocal.getUTCMonth() + 1
  ).padStart(2, '0')}-${String(tomorrowLocal.getUTCDate()).padStart(2, '0')}`;
  const tomorrowDow = tomorrowLocal.getUTCDay();

  for (const cfgDoc of rehCfgDocs) {
    const f = cfgDoc.fields;
    if (!f) continue;

    const groupId = strVal(f, 'groupId');
    const groupPrefs = prefsByGroup.get(groupId);
    const inQuietHours = isQuietHoursNow(groupPrefs, localNow);

    const autoEnabled = boolVal(f, 'autoNotifyEnabled', true);
    const weekday = Number(f.weekday?.integerValue ?? f.weekday?.doubleValue ?? 6);
    const fixedTime = strVal(f, 'time') || '18:30';
    const overrideNewDate = strVal(f, 'overrideNewDate');
    const overrideNewTime = strVal(f, 'overrideNewTime');
    const overrideOrigDate = strVal(f, 'overrideOriginalDate');
    const lastSentDate = strVal(f, 'lastReminderForDate');
    const lastLeaderSummaryDate = strVal(f, 'lastLeaderSummaryForDate');

    // --- 2A) 2-hour-before Rehearsal Reminder (Today) ---
    if (autoEnabled && !inQuietHours) {
      let effectiveDate = '';
      let effectiveTime = fixedTime;

      if (overrideNewDate && overrideNewDate >= todayLocalISO) {
        effectiveDate = overrideNewDate;
        effectiveTime = overrideNewTime || fixedTime;
      } else if (weekday === localDow && overrideOrigDate !== todayLocalISO) {
        effectiveDate = todayLocalISO;
        effectiveTime = fixedTime;
      }

      if (effectiveDate && effectiveDate === todayLocalISO && lastSentDate !== effectiveDate) {
        const startMs = getServiceStartTimestamp(effectiveDate, effectiveTime, tzOffsetHours);
        if (startMs) {
          const minsUntil = (startMs - nowMs) / 60000;
          if (minsUntil >= 0 && minsUntil <= 135) {
            const people = await audience();
            if (!people) return;
            const rehSongsRes = await fetch(`${baseFs}/rehearsalSongs?pageSize=200`, {
              headers: authHeader,
            });
            const rehSongDocs = rehSongsRes.ok
              ? ((await rehSongsRes.json()) as {
                  documents?: Array<{ fields?: Record<string, any> }>;
                }).documents || []
              : [];
            // Songs left for a later rehearsal are not for today
            const following = rehearsalAfter(
              (effectiveDate === overrideNewDate && overrideOrigDate) || effectiveDate,
              effectiveDate
            );
            const newSongsToStudy = rehSongDocs
              .filter(
                (rs) =>
                  strVal(rs.fields, 'groupId') === groupId &&
                  strVal(rs.fields, 'status') === 'studying' &&
                  strVal(rs.fields, 'rehearsalDate') < following &&
                  strVal(rs.fields, 'kind') === 'new_song'
              )
              .map((rs) => `${strVal(rs.fields, 'title')} (${strVal(rs.fields, 'suggestedKey')})`)
              .filter(Boolean);

            const notifTitle = `Hoy tenemos ensayo (${effectiveTime} hs) — ¡No faltes!`;
            const notifBody =
              newSongsToStudy.length > 0
                ? `Recuerda no faltar hoy. Canción nueva para estudiar en casa y traer aprendida: ${newSongsToStudy.join(', ')}.`
                : `Hoy tenemos ensayo de alabanza a las ${effectiveTime} hs. ¡No faltes, te esperamos puntual!`;

            await notify(people.groupDevices(groupId), notifTitle, notifBody);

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
                  targetAudience: { stringValue: 'all' },
                  category: { stringValue: 'rehearsal_2h' },
                  createdAt: { stringValue: nowIso },
                },
              }),
            });

            await markSent(authHeader, cfgDoc.name, 'lastReminderForDate', effectiveDate);
          }
        }
      }
    }

    // --- 2B) ~24h-before Rehearsal Attendance Summary (Leaders only) ---
    const leaderSummaryEnabled = boolVal(groupPrefs, 'leaderPreSummary', true);
    if (leaderSummaryEnabled && !inQuietHours) {
      let tomorrowRehDate = '';
      let tomorrowRehTime = fixedTime;
      if (overrideNewDate && overrideNewDate === tomorrowISO) {
        tomorrowRehDate = overrideNewDate;
        tomorrowRehTime = overrideNewTime || fixedTime;
      } else if (weekday === tomorrowDow && overrideOrigDate !== tomorrowISO) {
        tomorrowRehDate = tomorrowISO;
        tomorrowRehTime = fixedTime;
      }

      if (tomorrowRehDate && lastLeaderSummaryDate !== tomorrowRehDate) {
        const startMs = getServiceStartTimestamp(tomorrowRehDate, tomorrowRehTime, tzOffsetHours);
        if (startMs) {
          const minsUntil = (startMs - nowMs) / 60000;
          if (minsUntil >= 960 && minsUntil <= 1560) {
            const people = await audience();
            if (!people) return;
            const attDate = strVal(f, 'attendanceDate');
            const attMap = attDate === tomorrowRehDate ? mapFields(f, 'attendance') : {};
            let going = 0;
            let late = 0;
            let cant = 0;
            for (const val of Object.values(attMap)) {
              const st = strVal((val as any)?.mapValue?.fields, 'status');
              if (st === 'going') going++;
              else if (st === 'late') late++;
              else if (st === 'cant') cant++;
            }

            const notifTitle = `Resumen de ensayo para mañana (${tomorrowRehTime} hs)`;
            const notifBody = `Asistencia confirmada hasta ahora: ${going} van, ${late} llegan tarde y ${cant} no pueden.`;

            await notify(people.leaderDevices(groupId), notifTitle, notifBody);

            const nowIso = new Date().toISOString();
            const notifId = `rsum-${Date.now().toString(36)}`;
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
                  senderName: { stringValue: 'Resumen de Ensayo al Líder (24h)' },
                  targetAudience: { stringValue: 'leaders' },
                  category: { stringValue: 'leader_summary' },
                  createdAt: { stringValue: nowIso },
                },
              }),
            });

            await markSent(authHeader, cfgDoc.name, 'lastLeaderSummaryForDate', tomorrowRehDate);
          }
        }
      }
    }
  }
};

export const config: Config = {
  schedule: '*/15 * * * *',
};
