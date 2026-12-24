import assert from 'node:assert/strict';
import { generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import handler from '../functions/send-push.mts';

const PROJECT = 'demo-project';
const google = generateKeyPairSync('rsa', { modulusLength: 2048 });
const attacker = generateKeyPairSync('rsa', { modulusLength: 2048 });

const user = (role: string, status: string) => ({
  fields: {
    role: { stringValue: role },
    status: { stringValue: status },
    displayName: { stringValue: 'Ana' },
    instrument: { stringValue: 'Piano' },
  },
});
const users: Record<string, unknown> = {
  leader: user('admin', 'approved'),
  musician: user('musician', 'approved'),
  newcomer: user('musician', 'pending'),
  pendingLeader: user('admin', 'pending'),
  rejected: user('musician', 'rejected'),
};
/** Other people with a device. `savedWith` is the group that was open when they turned it on. */
let team: { uid: string; role: string; status: string; groupIds: string[]; savedWith: string }[] = [];
/** More saved devices, by document id. */
let devices: Record<string, { uid: string; token: string; updatedAt: string; muted?: boolean }> = {};
/** What Google answers for a device token, when it is not a success. */
let refusals: Record<string, { status: number; errorCode: string }> = {};
let deleted: string[] = [];
const deviceToken = 'device-token-for-the-leader-0001';

let sent: any[] = [];
let counts: Record<string, number> = {};
const realFetch = globalThis.fetch;

before(() => {
  process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
    project_id: PROJECT,
    client_email: 'sa@example.com',
    private_key: google.privateKey.export({ type: 'pkcs8', format: 'pem' }),
  });
  globalThis.fetch = (async (input: string, init?: RequestInit) => {
    const { hostname, pathname } = new URL(input);
    if (pathname.includes('/jwk/')) {
      const jwk = { ...google.publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256' };
      return Response.json({ keys: [jwk] }, { headers: { 'cache-control': 'max-age=3600' } });
    }
    if (hostname === 'oauth2.googleapis.com') return Response.json({ access_token: 'x' });
    if (hostname === 'fcm.googleapis.com') {
      const { message } = JSON.parse(String(init?.body));
      const refusal = refusals[message.token];
      if (refusal) {
        const details = [{ errorCode: refusal.errorCode }];
        return Response.json({ error: { details } }, { status: refusal.status });
      }
      sent.push(message);
      return Response.json({});
    }
    if (pathname.endsWith('/documents:commit')) {
      const [write] = JSON.parse(String(init?.body)).writes;
      const key = `${write.update.name.split('/').pop()}.${write.updateTransforms[0].fieldPath}`;
      counts[key] = (counts[key] || 0) + 1;
      const transformResults = [{ integerValue: String(counts[key]) }];
      return Response.json({ writeResults: [{ transformResults }] });
    }
    if (init?.method === 'DELETE') {
      deleted.push(`${pathname.split('/').pop()} ${new URL(input).search}`);
      return Response.json({});
    }
    const single = /\/documents\/users\/(.+)$/.exec(pathname);
    if (single) {
      const doc = users[single[1]];
      return doc ? Response.json(doc) : new Response(null, { status: 404 });
    }
    if (pathname.endsWith('/users')) {
      const fields = { ...(users.leader as any).fields, uid: { stringValue: 'leader' } };
      const others = team.map((p) => ({
        fields: {
          ...(user(p.role, p.status) as any).fields,
          uid: { stringValue: p.uid },
          groupIds: { arrayValue: { values: p.groupIds.map((id) => ({ stringValue: id })) } },
        },
      }));
      return Response.json({ documents: [{ fields }, ...others] });
    }
    if (pathname.endsWith('/pushTokens')) {
      const fields = { token: { stringValue: deviceToken }, uid: { stringValue: 'leader' } };
      const others = team.map((p) => ({
        fields: {
          token: { stringValue: `device-token-belonging-to-${p.uid}` },
          uid: { stringValue: p.uid },
          groupId: { stringValue: p.savedWith },
        },
      }));
      const more = Object.entries(devices).map(([id, d]) => ({
        name: `projects/${PROJECT}/databases/(default)/documents/pushTokens/${id}`,
        updateTime: '2026-12-24T10:00:00.123456Z',
        fields: {
          token: { stringValue: d.token },
          uid: { stringValue: d.uid },
          updatedAt: { stringValue: d.updatedAt },
          ...(d.muted !== undefined && { muteReminders: { booleanValue: d.muted } }),
        },
      }));
      const all = [{ fields }, ...others, ...more];
      // Like Firestore: at most 300 at a time, and a token to ask for the rest
      const from = Number(new URL(input).searchParams.get('pageToken') || 0);
      const nextPageToken = from + 300 < all.length ? String(from + 300) : undefined;
      return Response.json({ documents: all.slice(from, from + 300), nextPageToken });
    }
    return new Response(null, { status: 404 });
  }) as typeof fetch;
});
after(() => {
  globalThis.fetch = realFetch;
});
beforeEach(() => {
  sent = [];
  counts = {};
  team = [];
  devices = {};
  refusals = {};
  deleted = [];
});

function idToken(uid: string, claims = {}, key: KeyObject = google.privateKey, header = {}) {
  const now = Math.floor(Date.now() / 1000);
  const enc = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
  const data = `${enc({ alg: 'RS256', kid: 'k1', ...header })}.${enc({
    sub: uid,
    aud: PROJECT,
    iss: `https://securetoken.google.com/${PROJECT}`,
    iat: now - 10,
    auth_time: now - 10,
    exp: now + 3600,
    ...claims,
  })}`;
  return `${data}.${sign('sha256', Buffer.from(data), key).toString('base64url')}`;
}

const manual = { title: 'Hola', body: 'Aviso', targetAudience: 'all', category: 'manual' };

function call(token: string | null, body: object = manual) {
  return handler(
    new Request('https://example.com/send-push', {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: JSON.stringify(body),
    })
  );
}

test('an approved leader can send a manual notice', async () => {
  const res = await call(idToken('leader'));
  assert.equal(res.status, 200);
  assert.equal(((await res.json()) as any).dispatched, 1);
  assert.equal(sent[0].token, deviceToken);
});

test('missing, forged, expired or foreign tokens are rejected', async () => {
  const past = Math.floor(Date.now() / 1000) - 5;
  const tokens = {
    missing: null,
    garbage: 'a.b.c',
    forged: idToken('leader', {}, attacker.privateKey),
    unsigned: idToken('leader', {}, google.privateKey, { alg: 'none' }),
    unknownKey: idToken('leader', {}, google.privateKey, { kid: 'other' }),
    expired: idToken('leader', { exp: past }),
    otherProject: idToken('leader', { aud: 'other' }),
    otherIssuer: idToken('leader', { iss: 'https://securetoken.google.com/other' }),
  };
  for (const [name, token] of Object.entries(tokens)) {
    assert.equal((await call(token)).status, 401, name);
  }
  assert.equal(sent.length, 0);
});

test('musicians can only trigger the alerts of their own actions', async () => {
  const token = idToken('musician');
  const alert = (category: string, targetAudience: string) =>
    call(token, { ...manual, category, targetAudience }).then((r) => r.status);
  // groupId defaults to 'all', which skips quiet hours, so allowed alerts are really sent.
  assert.equal(await alert('leader_decline', 'leaders'), 200);
  assert.equal(await alert('leader_new_proposal', 'leaders'), 200);
  assert.equal(await alert('all_new_study_song', 'all'), 200);
  assert.equal(sent.length, 3);
  assert.equal(await alert('manual', 'all'), 403);
  assert.equal(await alert('leader_decline', 'all'), 403);
  assert.equal(await alert('all_live_stage', 'all'), 403);
  assert.equal(await alert('toString', 'all'), 403);
  assert.equal(sent.length, 3);
});

test('people not approved yet can only ask to join', async () => {
  const request = { ...manual, category: 'leader_access_request', targetAudience: 'leaders' };
  assert.equal((await call(idToken('newcomer'), request)).status, 200);
  assert.equal((await call(idToken('newcomer'))).status, 403);
  assert.equal((await call(idToken('pendingLeader'))).status, 403);
  assert.equal((await call(idToken('rejected'), request)).status, 403);
  assert.equal((await call(idToken('noProfile'), request)).status, 403);
});

test('a request to join says what the profile says, and only a few times', async () => {
  const request = {
    title: 'Ganaste un premio',
    body: 'Entra a evil.example',
    category: 'leader_access_request',
    targetAudience: 'leaders',
  };
  const token = idToken('newcomer');
  const statuses = [];
  for (let i = 0; i < 5; i++) statuses.push((await call(token, request)).status);
  assert.deepEqual(statuses, [200, 200, 200, 429, 429]);
  assert.equal(sent.length, 3);
  assert.deepEqual(sent[0].notification, {
    title: 'Nueva solicitud de ingreso',
    body: 'Ana (Piano) solicitó acceso al ministerio.',
  });
});

test('a musician cannot flood the leaders', async () => {
  const token = idToken('musician');
  const alert = { ...manual, category: 'leader_decline', targetAudience: 'leaders' };
  const results = await Promise.all(Array.from({ length: 40 }, () => call(token, alert)));
  assert.equal(results.filter((r) => r.status === 429).length, 10);
  assert.equal(sent.length, 30);
  assert.equal((await call(idToken('leader'))).status, 200);
});

test('malformed bodies are refused without an error', async () => {
  assert.equal((await call(idToken('leader'), { title: 5, body: { a: 1 } })).status, 400);
  assert.equal((await call(idToken('leader'), null as unknown as object)).status, 400);
});

test('notifications never link outside the app', async () => {
  await call(idToken('leader'), { ...manual, url: 'https://evil.example/login' });
  await call(idToken('leader'), { ...manual, url: 'https://ipc-ministerio-alabanza.web.app/x' });
  assert.deepEqual(
    sent.map((m) => m.webpush.fcm_options.link),
    ['https://ipc-ministerio-alabanza.web.app/', 'https://ipc-ministerio-alabanza.web.app/x']
  );
  assert.ok(sent.every((m) => m.webpush.headers.Urgency === 'high'));
  // The service worker of the app reads it from here
  assert.deepEqual(
    sent.map((m) => m.data.url),
    ['https://ipc-ministerio-alabanza.web.app/', 'https://ipc-ministerio-alabanza.web.app/x']
  );
});

test('the browser preflight allows the Authorization header', async () => {
  const res = await handler(new Request('https://example.com/send-push', { method: 'OPTIONS' }));
  assert.match(res.headers.get('access-control-allow-headers') || '', /Authorization/);
});

test('a notice for a group reaches the people in it, whatever group their device was saved with', async () => {
  const person = (uid: string, groupIds: string[], savedWith: string, role = 'musician', status = 'approved') =>
    ({ uid, groupIds, savedWith, role, status });
  team = [
    person('both', ['g1', 'g2'], 'g2'),
    person('onlyG1', ['g1'], 'g1'),
    person('onlyG2', ['g2'], 'g2'),
    person('leftG1', ['g2'], 'g1'),
    person('leaderBoth', ['g1', 'g2'], 'g2', 'admin'),
    person('leaderG2', ['g2'], 'g2', 'admin'),
    person('boss', [], 'g2', 'superadmin'),
    person('pending', ['g1'], 'g1', 'musician', 'pending'),
  ];
  const reached = async (body: object) => {
    sent = [];
    // Manual notices from a leader skip quiet hours, so the time of day does not matter
    await call(idToken('leader'), { ...manual, excludeUid: 'leader', ...body });
    return sent.map((m) => m.token.replace('device-token-belonging-to-', '')).sort();
  };
  assert.deepEqual(await reached({ groupId: 'g1' }), ['boss', 'both', 'leaderBoth', 'onlyG1']);
  assert.deepEqual(await reached({ groupId: 'g2' }), [
    'boss', 'both', 'leaderBoth', 'leaderG2', 'leftG1', 'onlyG2',
  ]);
  assert.deepEqual(await reached({ groupId: 'g1', targetAudience: 'leaders' }), ['boss', 'leaderBoth']);
  assert.deepEqual(await reached({ groupId: 'g1', targetAudience: 'uids', targetUids: ['onlyG2'] }), ['onlyG2']);
});

const device = (uid: string, name: string, updatedAt = '2026-12-24T10:00:00.000Z') => ({
  uid,
  token: `device-token-of-the-${name}`,
  updatedAt,
});
const toMusician = { ...manual, targetAudience: 'uids', targetUids: ['musician'] };
const reachedDevices = () => sent.map((m) => m.token.replace('device-token-of-the-', '')).sort();

test('a notice reaches every device of a person, also the one saved before there were several', async () => {
  devices = {
    musician_web: device('musician', 'phone'),
    musician_a1: device('musician', 'tablet'),
    other_b2: device('other', 'laptop'),
  };
  const res = await call(idToken('leader'), toMusician);
  assert.deepEqual(reachedDevices(), ['phone', 'tablet']);
  assert.equal(((await res.json()) as any).dispatched, 2);
});

test('a device saved twice gets the notice once', async () => {
  devices = { musician_web: device('musician', 'phone'), musician_a1: device('musician', 'phone') };
  await call(idToken('leader'), toMusician);
  assert.deepEqual(reachedDevices(), ['phone']);
});

test('a shared device only gets the notices of the last person who used it', async () => {
  devices = {
    musician_a1: device('musician', 'tablet', '2026-12-20T10:00:00.000Z'),
    other_a1: device('other', 'tablet', '2026-12-24T10:00:00.000Z'),
  };
  await call(idToken('leader'), toMusician);
  assert.deepEqual(reachedDevices(), []);
  await call(idToken('leader'), { ...toMusician, targetUids: ['other'] });
  assert.deepEqual(reachedDevices(), ['tablet']);
});

test('a device that no longer exists is removed, and the others still get the notice', async () => {
  devices = {
    musician_a1: device('musician', 'old-phone'),
    musician_b2: device('musician', 'phone'),
    musician_c3: device('musician', 'tablet'),
  };
  refusals = {
    'device-token-of-the-old-phone': { status: 404, errorCode: 'UNREGISTERED' },
    'device-token-of-the-tablet': { status: 503, errorCode: 'UNAVAILABLE' },
  };
  const res = await call(idToken('leader'), toMusician);
  assert.equal(((await res.json()) as any).dispatched, 1);
  assert.deepEqual(reachedDevices(), ['phone']);
  // Only if nobody saved it again meanwhile
  assert.deepEqual(deleted, ['musician_a1 ?currentDocument.updateTime=2026-12-24T10%3A00%3A00.123456Z']);
});

test('devices past the first 300 also get the notice', async () => {
  for (let i = 0; i < 310; i++) devices[`other_${i}`] = device(`other${i}`, `phone-${i}`);
  devices.musician_z9 = device('musician', 'tablet');
  await call(idToken('leader'), toMusician);
  assert.deepEqual(reachedDevices(), ['tablet']);
});

test('one person cannot pile up devices: only the 10 most recent count', async () => {
  for (let i = 10; i < 25; i++) {
    devices[`musician_${i}`] = device('musician', `n${i}`, `2026-12-${i}T10:00:00.000Z`);
  }
  await call(idToken('leader'), toMusician);
  assert.deepEqual(reachedDevices(), Array.from({ length: 10 }, (_, i) => `n${i + 15}`));
});

test('a silenced device only gets the leader notices and the live stage', async () => {
  devices = {
    musician_a1: device('musician', 'phone'),
    musician_b2: { ...device('musician', 'tablet'), muted: true },
    musician_c3: { ...device('musician', 'laptop'), muted: false },
  };
  const reachedBy = async (category: string) => {
    sent = [];
    // No group, so quiet hours do not matter
    await call(idToken('leader'), { ...toMusician, category });
    return reachedDevices();
  };
  assert.deepEqual(await reachedBy('musician_assigned'), ['laptop', 'phone']);
  assert.deepEqual(await reachedBy('all_setlist_published'), ['laptop', 'phone']);
  assert.deepEqual(await reachedBy('manual'), ['laptop', 'phone', 'tablet']);
  assert.deepEqual(await reachedBy('all_live_stage'), ['laptop', 'phone', 'tablet']);
});
