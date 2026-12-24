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
      sent.push(JSON.parse(String(init?.body)).message);
      return Response.json({});
    }
    if (pathname.endsWith('/documents:commit')) {
      const [write] = JSON.parse(String(init?.body)).writes;
      const key = `${write.update.name.split('/').pop()}.${write.updateTransforms[0].fieldPath}`;
      counts[key] = (counts[key] || 0) + 1;
      const transformResults = [{ integerValue: String(counts[key]) }];
      return Response.json({ writeResults: [{ transformResults }] });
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
      return Response.json({ documents: [{ fields }, ...others] });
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
