import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import handler from '../functions/scheduled-reminders.mts';

const NOW = Date.parse('2026-12-27T12:00:00Z'); // 09:00 in Argentina
const DOCS = 'projects/demo-project/databases/(default)/documents';

const enc = (v: any): any => {
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(enc) } };
  return { mapValue: { fields: encFields(v) } };
};
const encFields = (o: object) =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)]));

let db: Record<string, Record<string, any>>;
/** Tokens of devices that no longer exist. */
let gone: Set<string>;
/** Documents read, by collection. */
let reads: Record<string, number>;
let sent: { token: string; title: string; body: string; url: string }[];
const realFetch = globalThis.fetch;
const realNow = Date.now;

const run = async (atMs = NOW) => {
  Date.now = () => atMs;
  await handler();
};
const warmups = () => sent.filter((m) => /voz/i.test(m.title));
const reminders = () => sent.filter((m) => m.title.startsWith('En 1 hora'));

before(() => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
    project_id: 'demo-project',
    client_email: 'sa@example.com',
    private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
  });
  globalThis.fetch = (async (input: string, init?: RequestInit) => {
    const url = new URL(input); // like the real fetch, rejects anything but a full URL
    const body = init?.body && url.hostname !== 'oauth2.googleapis.com'
      ? JSON.parse(String(init.body))
      : undefined;
    if (url.hostname === 'oauth2.googleapis.com') return Response.json({ access_token: 'x' });
    if (url.hostname === 'fcm.googleapis.com') {
      if (gone.has(body.message.token)) {
        const details = [{ errorCode: 'UNREGISTERED' }];
        return Response.json({ error: { details } }, { status: 404 });
      }
      sent.push({ token: body.message.token, ...body.message.notification, ...body.message.data });
      return Response.json({});
    }
    assert.equal(url.hostname, 'firestore.googleapis.com');
    const found = (collection: string, entries: [string, any][]) => {
      reads[collection] = (reads[collection] ?? 0) + entries.length;
      return entries.map(([docId, fields]) => ({
        name: `${DOCS}/${collection}/${docId}`,
        updateTime: '2026-12-24T10:00:00.123456Z',
        fields,
      }));
    };
    if (url.pathname.endsWith(':runQuery')) {
      const { from, where } = body.structuredQuery;
      const collection = from[0].collectionId;
      const matches = Object.entries(db[collection] || {}).filter(([, fields]) =>
        where.compositeFilter.filters.every(({ fieldFilter: f }: any) => {
          const value = fields[f.field.fieldPath]?.stringValue;
          if (value === undefined) return false;
          return f.op === 'LESS_THAN_OR_EQUAL'
            ? value <= f.value.stringValue
            : value >= f.value.stringValue;
        })
      );
      const documents = found(collection, matches);
      return Response.json(documents.length ? documents.map((document) => ({ document })) : [{}]);
    }
    if (url.pathname.endsWith(':commit')) return Response.json({});
    const [collection, id] = url.pathname.replace(`/v1/${DOCS}/`, '').split('/');
    if (init?.method === 'PATCH') {
      Object.assign(db[collection][id], body.fields);
      return Response.json({});
    }
    if (init?.method === 'DELETE') {
      delete db[collection][id];
      return Response.json({});
    }
    if (init?.method === 'POST') {
      (db[collection] ??= {})[url.searchParams.get('documentId')!] = body.fields;
      return Response.json({});
    }
    if (id) {
      const [doc] = found(collection, Object.entries(db[collection] || {}).filter(([k]) => k === id));
      return doc ? Response.json(doc) : new Response(null, { status: 404 });
    }
    return Response.json({ documents: found(collection, Object.entries(db[collection] || {})) });
  }) as typeof fetch;
});

beforeEach(() => {
  sent = [];
  reads = {};
  gone = new Set();
  const person = (uid: string, displayName: string, instrument: string, groupIds = ['g1']) =>
    encFields({ uid, displayName, instrument, role: 'musician', status: 'approved', groupIds });
  const token = (uid: string) =>
    encFields({ uid, token: `device-token-belonging-to-${uid}`, groupId: 'g1' });
  db = {
    services: {
      svc1: encFields({
        id: 'svc1',
        groupId: 'g1',
        date: '2026-12-27',
        time: '10:00',
        title: 'Culto',
        items: [{ songId: 's1', key: 'C', leadVocal: 'Juli' }],
        crew: { 'Voz principal': 'Juli', Piano: 'Mateo' },
      }),
    },
    songs: { s1: encFields({ id: 's1', title: 'Te doy gloria' }) },
    users: {
      juli: person('juli', 'Julieta Paz', 'Voz principal'),
      mateo: person('mateo', 'Mateo', 'Piano'),
      other: person('other', 'Juli Sosa', 'Voz principal', ['g2']),
    },
    pushTokens: { a: token('juli'), b: token('mateo') },
  };
});

after(() => {
  globalThis.fetch = realFetch;
  Date.now = realNow;
});

test('one hour before, only the singers are told to warm up', async () => {
  await run();
  assert.deepEqual(warmups().map((m) => m.token), ['device-token-belonging-to-juli']);
  assert.match(warmups()[0].body, /Te doy gloria \(C\)/);
  assert.equal(reminders().length, 2);
  const bell = Object.values(db.notifications).find(
    (n) => n.category.stringValue === 'musician_vocal_warmup'
  )!;
  assert.deepEqual(bell.targetUids, enc(['juli']));
});

test('a reminder of a service opens that service', async () => {
  await run();
  assert.ok(sent.length > 0);
  for (const m of sent) {
    assert.equal(m.url, 'https://ipc-ministerio-alabanza.web.app/?servicio=svc1');
  }
  for (const bell of Object.values(db.notifications)) assert.deepEqual(bell.serviceId, enc('svc1'));
});

test('later runs do not repeat a reminder that was already sent', async () => {
  await run();
  await run(NOW + 15 * 60_000);
  assert.equal(warmups().length, 1);
  assert.equal(reminders().length, 2);
});

test('no warm-up too early, or when the leader turned it off', async () => {
  await run(NOW - 60 * 60_000);
  assert.equal(warmups().length, 0);
  db.notificationPrefs = { g1: encFields({ groupId: 'g1', musicianVocalWarmup: false }) };
  await run();
  assert.equal(warmups().length, 0);
  assert.equal(reminders().length, 2);
});

test('the rehearsal reminder names the songs of that day, not those left for later', async () => {
  const study = (title: string, rehearsalDate: string, status = 'studying') =>
    encFields({ groupId: 'g1', kind: 'new_song', status, title, suggestedKey: 'G', rehearsalDate });
  db.rehearsalConfigs = {
    g1: encFields({ groupId: 'g1', time: '10:00', overrideOriginalDate: '2026-12-26', overrideNewDate: '2026-12-27' }),
  };
  db.rehearsalSongs = {
    a: study('Hoy', '2026-12-26'),
    b: study('Otro día', '2027-01-02'),
    c: study('Sin aceptar', '2026-12-26', 'proposed'),
  };
  await run();
  const rehearsal = sent.filter((m) => m.title.startsWith('Hoy tenemos ensayo'));
  assert.ok(rehearsal.length > 0);
  assert.match(rehearsal[0].body, /Hoy \(G\)/);
  assert.doesNotMatch(rehearsal[0].body, /Otro día|Sin aceptar/);
});

test('the reminder reaches everyone in the group, whatever group their device was saved with', async () => {
  const person = (uid: string, groupIds: string[], role = 'musician', status = 'approved') => {
    db.users[uid] = encFields({ uid, displayName: uid, instrument: 'Bajo', role, status, groupIds });
    // Everyone turned notifications on with g2 open, except the one who later left g1
    const groupId = uid === 'left' ? 'g1' : 'g2';
    db.pushTokens[uid] = encFields({ uid, token: `device-token-belonging-to-${uid}`, groupId });
  };
  person('both', ['g1', 'g2']);
  person('noGroups', []);
  person('boss', ['g2'], 'superadmin');
  person('left', ['g2']);
  person('pending', ['g1'], 'musician', 'pending');
  await run();
  assert.deepEqual(
    reminders().map((m) => m.token.replace('device-token-belonging-to-', '')).sort(),
    ['boss', 'both', 'juli', 'mateo', 'noGroups']
  );
});

test('if the people cannot be read, the reminder is left for the next run', async () => {
  const working = globalThis.fetch;
  globalThis.fetch = (async (input: string, init?: RequestInit) =>
    new URL(input).pathname.endsWith('/users')
      ? new Response(null, { status: 503 })
      : working(input, init)) as typeof fetch;
  await run();
  globalThis.fetch = working;
  assert.equal(sent.length, 0);
  await run(NOW + 15 * 60_000);
  assert.equal(reminders().length, 2);
});

test('a reminder reaches every device of a person and removes the ones that no longer exist', async () => {
  const add = (id: string, token: string) => {
    db.pushTokens[id] = encFields({ uid: 'juli', token, updatedAt: '2026-12-24T10:00:00.000Z' });
  };
  add('juli_a1', 'device-token-of-the-tablet');
  add('juli_b2', 'device-token-of-the-old-phone');
  gone = new Set(['device-token-of-the-old-phone']);
  await run();
  const juli = ['device-token-belonging-to-juli', 'device-token-of-the-tablet'];
  assert.deepEqual(warmups().map((m) => m.token).sort(), juli);
  assert.deepEqual(Object.keys(db.pushTokens).sort(), ['a', 'b', 'juli_a1']);
});

test('a silenced device gets no reminders', async () => {
  Object.assign(db.pushTokens.a, encFields({ muteReminders: true }));
  await run();
  assert.deepEqual(sent.map((m) => m.token), ['device-token-belonging-to-mateo']);
});

test('with nothing to send, only the nearby services are read', async () => {
  for (let i = 0; i < 250; i++) db.songs[`x${i}`] = encFields({ id: `x${i}`, title: 'Otra' });
  for (const date of ['2026-12-06', '2026-12-13', '2027-01-10']) {
    db.services[date] = encFields({ id: date, groupId: 'g1', date, time: '10:00' });
  }
  await run(NOW - 5 * 60 * 60_000); // Sunday, 04:00
  assert.deepEqual(sent, []);
  assert.deepEqual(reads, { services: 1, rehearsalConfigs: 0, notificationPrefs: 0 });

  await run();
  assert.equal(reminders().length, 2);
  assert.equal(reads.songs, 1); // The one in the setlist
});

test('an event of several days is found when it ends, however long ago it started', async () => {
  db.services = {
    camp: encFields({ id: 'camp', groupId: 'g1', date: '2026-12-10', endDate: '2026-12-27', time: '05:00' }),
  };
  await run();
  assert.equal(reads.services, 1);
  assert.equal(reads.liveSessions, 0); // It was due, so the live sessions were looked up
});
