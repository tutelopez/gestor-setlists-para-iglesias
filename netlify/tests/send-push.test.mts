import assert from 'node:assert/strict';
import { generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import handler from '../functions/send-push.mts';

const PROJECT = 'demo-project';
const google = generateKeyPairSync('rsa', { modulusLength: 2048 });
const attacker = generateKeyPairSync('rsa', { modulusLength: 2048 });

const user = (role: string, status: string) => ({
  fields: { role: { stringValue: role }, status: { stringValue: status } },
});
const users: Record<string, unknown> = {
  leader: user('admin', 'approved'),
  musician: user('musician', 'approved'),
  newcomer: user('musician', 'pending'),
  pendingLeader: user('admin', 'pending'),
  rejected: user('musician', 'rejected'),
};
const deviceToken = 'device-token-for-the-leader-0001';

let sent: any[] = [];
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
    const single = /\/documents\/users\/(.+)$/.exec(pathname);
    if (single) {
      const doc = users[single[1]];
      return doc ? Response.json(doc) : new Response(null, { status: 404 });
    }
    if (pathname.endsWith('/users')) {
      const fields = { ...(users.leader as any).fields, uid: { stringValue: 'leader' } };
      return Response.json({ documents: [{ fields }] });
    }
    if (pathname.endsWith('/pushTokens')) {
      const fields = { token: { stringValue: deviceToken }, uid: { stringValue: 'leader' } };
      return Response.json({ documents: [{ fields }] });
    }
    return new Response(null, { status: 404 });
  }) as typeof fetch;
});
after(() => {
  globalThis.fetch = realFetch;
});
beforeEach(() => {
  sent = [];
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
