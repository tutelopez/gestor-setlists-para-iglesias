import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { BlobsServer } from '@netlify/blobs/server';
import backups from '../functions/backups.mts';
import runBackup from '../functions/scheduled-backup.mts';
import { backupStore, expiredBackups, listBackups } from '../lib/backup-store.mts';
import {
  compareWithToday,
  formatBackupMoment,
  recoveredService,
  recoveredSong,
  songsToBringBack,
} from '../../src/lib/backups.ts';
import type { ServicePlan, Song } from '../../src/types.ts';

const PROJECT = 'demo-project';
const google = generateKeyPairSync('rsa', { modulusLength: 2048 });
const realFetch = globalThis.fetch;
const DAY = 24 * 3600_000;

/** What Firestore holds: each document as its REST API returns it. */
let database: Record<string, { fields: Record<string, any> }[]> = {};
let failing = '';
let requested: string[] = [];
let server: BlobsServer;
let directory = '';

const profile = (role: string, status: string) => ({
  fields: { role: { stringValue: role }, status: { stringValue: status } },
});
const users: Record<string, unknown> = {
  leader: profile('admin', 'approved'),
  superadmin: profile('superadmin', 'approved'),
  musician: profile('musician', 'approved'),
  pendingLeader: profile('admin', 'pending'),
};

before(async () => {
  directory = await mkdtemp(join(tmpdir(), 'backups-'));
  server = new BlobsServer({ directory, token: 'local' });
  const { port } = await server.start();
  const url = `http://localhost:${port}`;
  process.env.NETLIFY_BLOBS_CONTEXT = Buffer.from(
    JSON.stringify({ edgeURL: url, uncachedEdgeURL: url, token: 'local', siteID: 'site' })
  ).toString('base64');
  process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
    project_id: PROJECT,
    client_email: 'sa@example.com',
    private_key: google.privateKey.export({ type: 'pkcs8', format: 'pem' }),
  });
  globalThis.fetch = (async (input: string, init?: RequestInit) => {
    const { hostname, pathname, searchParams } = new URL(input);
    if (hostname === 'localhost') return realFetch(input, init);
    if (pathname.includes('/jwk/')) {
      const jwk = { ...google.publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256' };
      return Response.json({ keys: [jwk] }, { headers: { 'cache-control': 'max-age=3600' } });
    }
    if (hostname === 'oauth2.googleapis.com') return Response.json({ access_token: 'x' });
    const [name, id] = pathname.split('/documents/')[1].split('/');
    requested.push(name);
    if (id) {
      return users[id] ? Response.json(users[id]) : new Response(null, { status: 404 });
    }
    if (name === failing) return new Response(null, { status: 503 });
    // Pages of two, to prove that every page is read
    const from = Number(searchParams.get('pageToken') || 0);
    const documents = (database[name] || []).slice(from, from + 2);
    const more = (database[name] || []).length > from + 2;
    return Response.json({
      ...(documents.length && { documents }),
      ...(more && { nextPageToken: String(from + 2) }),
    });
  }) as typeof fetch;
});

after(async () => {
  globalThis.fetch = realFetch;
  await server.stop();
  await rm(directory, { recursive: true });
});

beforeEach(async () => {
  const store = backupStore();
  for (const id of await listBackups()) await store.delete(id);
  failing = '';
  requested = [];
  database = {
    songs: ['a', 'b', 'c', 'd', 'e'].map((id) => ({
      fields: {
        id: { stringValue: id },
        bpm: { integerValue: '72' },
        tags: { arrayValue: { values: [{ stringValue: 'Gracia' }] } },
        vocalists: {
          arrayValue: { values: [{ mapValue: { fields: { name: { stringValue: 'Ana' } } } }] },
        },
      },
    })),
    services: [
      {
        fields: {
          id: { stringValue: 's1' },
          autoNotifyEnabled: { booleanValue: false },
          items: { arrayValue: {} },
          crew: { mapValue: {} },
        },
      },
    ],
  };
});

function idToken(uid: string): string {
  const now = Math.floor(Date.now() / 1000);
  const part = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const body = `${part({ alg: 'RS256', kid: 'k1' })}.${part({
    sub: uid,
    aud: PROJECT,
    iss: `https://securetoken.google.com/${PROJECT}`,
    iat: now,
    auth_time: now,
    exp: now + 3600,
  })}`;
  return `${body}.${sign('RSA-SHA256', Buffer.from(body), google.privateKey).toString('base64url')}`;
}

const ask = (uid: string | null, query = '', method = 'GET') =>
  backups(
    new Request(`https://x.netlify.app/.netlify/functions/backups${query}`, {
      method,
      headers: {
        origin: 'https://ipc-ministerio-alabanza.web.app',
        ...(uid && { authorization: `Bearer ${idToken(uid)}` }),
      },
    })
  );

test('the copy has every page of each collection, as plain values', async () => {
  await runBackup();
  const [id] = await listBackups();
  const copy = await backupStore().get(id, { type: 'json' });
  assert.equal(copy.songs.length, 5);
  assert.deepEqual(copy.songs[0], {
    id: 'a',
    bpm: 72,
    tags: ['Gracia'],
    vocalists: [{ name: 'Ana' }],
  });
  assert.deepEqual(copy.services, [{ id: 's1', autoNotifyEnabled: false, items: [], crew: {} }]);
  assert.deepEqual(copy.groups, []);
});

test('accounts and what only its author reads are never copied', async () => {
  await runBackup();
  for (const name of ['users', 'invites', 'pushTokens', 'personalNotes', 'unavailability']) {
    assert.ok(!requested.includes(name), name);
  }
});

test('if a collection cannot be read, nothing is saved and nothing is deleted', async () => {
  const old = '2020-01-01T00:00:00Z';
  await backupStore().setJSON(old, {});
  failing = 'services';
  await assert.rejects(runBackup());
  assert.deepEqual(await listBackups(), [old]);
});

test('a new copy clears the expired ones', async () => {
  await backupStore().setJSON('2020-01-01T00:00:00Z', {});
  await runBackup();
  const ids = await listBackups();
  assert.equal(ids.length, 1);
  assert.notEqual(ids[0], '2020-01-01T00:00:00Z');
});

test('keeps all for a week, one a day for a month and one a month for a year', () => {
  let ids: string[] = [];
  let now = Date.parse('2025-01-01T00:00:00Z');
  const end = now + 800 * DAY;
  for (; now <= end; now += DAY / 4) {
    ids.push(new Date(now).toISOString().replace('.000Z', 'Z'));
    const gone = new Set(expiredBackups(ids, now));
    ids = ids.filter((id) => !gone.has(id));
  }
  const ages = ids.map((id) => (end - Date.parse(id)) / DAY);
  assert.equal(ages.filter((a) => a <= 7).length, 29);
  assert.ok(Math.abs(ages.filter((a) => a > 7 && a <= 30).length - 23) <= 1);
  const monthly = ages.filter((a) => a > 30);
  assert.ok(monthly.length >= 11 && monthly.length <= 13, String(monthly.length));
  assert.ok(Math.max(...ages) > 330 && Math.max(...ages) <= 365);
});

test('only approved leaders see the copies', async () => {
  await runBackup();
  const [id] = await listBackups();
  for (const query of ['', `?id=${id}`]) {
    assert.equal((await ask(null, query)).status, 401);
    for (const uid of ['musician', 'pendingLeader', 'stranger']) {
      const res = await ask(uid, query);
      assert.equal(res.status, 403, uid);
      assert.ok(!(await res.text()).includes('Gracia'));
    }
  }
  for (const uid of ['leader', 'superadmin']) {
    assert.deepEqual(await (await ask(uid)).json(), { backups: [id] });
    const res = await ask(uid, `?id=${id}`);
    assert.equal(res.headers.get('cache-control'), 'private, no-store');
    assert.equal(((await res.json()) as any).songs.length, 5);
  }
});

test('an unknown copy, a made-up name and other methods are refused', async () => {
  assert.equal((await ask('leader', '?id=2020-01-01T00:00:00Z')).status, 404);
  assert.equal((await ask('leader', '?id=../other')).status, 404);
  assert.equal((await ask('leader', '?id=')).status, 404);
  assert.equal((await ask('leader', '', 'DELETE')).status, 405);
  assert.equal((await ask(null, '', 'OPTIONS')).status, 204);
});

// --- What the app does with a copy ---

const song = (id: string, extra: Partial<Song> = {}): Song => ({
  id,
  title: `Canción ${id}`,
  artist: 'Autor',
  originalKey: 'D',
  tempo: 'lenta',
  lyricsChords: 'D  G',
  timesPlayed: 1,
  createdBy: 'ana',
  updatedAt: '2026-12-01',
  ...extra,
});
const service = (id: string, extra: Partial<ServicePlan> = {}): ServicePlan => ({
  id,
  groupId: 'g',
  date: '2026-12-27',
  title: 'Culto Dominical',
  items: [{ songId: 'a', key: 'D' }],
  crew: { Piano: 'Ana', Bajo: 'Luis' },
  updatedAt: '2026-12-01',
  ...extra,
});

test('shows what was deleted and what changed, not what changes on its own', () => {
  const copy = {
    exportedAt: '',
    songs: [song('a'), song('b'), song('c')],
    services: [service('x'), service('y'), service('z')],
  };
  const found = compareWithToday(
    copy,
    [
      song('a', { timesPlayed: 9, lastPlayedAt: '2026-12-20', updatedAt: '2026-12-20', bpm: undefined }),
      song('c', { originalKey: 'E', preferredKey: 'E', lyricsChords: 'E  A' }),
      song('new'),
    ],
    [
      service('x', { crewConfirmations: { Piano: 'confirmed' }, reminderSentAt: '2026-12-27' }),
      service('z', { items: [] }),
    ]
  );
  assert.deepEqual(found.missingSongs.map((s) => s.id), ['b']);
  assert.deepEqual(found.changedSongs.map((c) => [c.saved.id, c.parts.sort()]), [
    ['c', ['letra y acordes', 'tono']],
  ]);
  assert.deepEqual(found.missingServices.map((s) => s.id), ['y']);
  assert.deepEqual(found.changedServices.map((c) => [c.saved.id, c.parts]), [['z', ['canciones']]]);
});

test('a setlist brings back its deleted songs, and only those', () => {
  const setlist = service('x', { items: ['a', 'b'].map((songId) => ({ songId, key: 'D' })) });
  const copy = { exportedAt: '', songs: [song('a'), song('b'), song('c')], services: [setlist] };
  assert.deepEqual(songsToBringBack(setlist, copy, [song('a')]).map((s) => s.id), ['b']);
});

test('a recovered song keeps how often it was played and its author', () => {
  const now = song('a', { lyricsChords: 'mal', timesPlayed: 7, lastPlayedAt: '2026-12-20' });
  const back = recoveredSong(song('a'), now, 'luis');
  assert.equal(back.lyricsChords, 'D  G');
  assert.equal(back.timesPlayed, 7);
  assert.equal(back.lastPlayedAt, '2026-12-20');
  assert.equal(back.createdBy, 'ana');
  // Deleted: the rules only let someone create songs of their own
  assert.equal(recoveredSong(song('a'), undefined, 'luis').createdBy, 'luis');
});

test('a recovered setlist keeps today’s answers and does not repeat reminders', () => {
  const saved = service('x', { crewConfirmations: { Piano: 'pending', Bajo: 'confirmed' } });
  const now = service('x', {
    items: [],
    crew: { Piano: 'Ana', Bajo: 'Sara' },
    crewConfirmations: { Piano: 'declined', Bajo: 'declined' },
    reminderSentAt: '2026-12-27T09:00:00Z',
  });
  const back = recoveredService(saved, now);
  assert.equal(back.items.length, 1);
  assert.deepEqual(back.crewConfirmations, { Piano: 'declined', Bajo: 'confirmed' });
  assert.equal(back.reminderSentAt, '2026-12-27T09:00:00Z');
});

test('names the moment of a copy', () => {
  const now = new Date(2026, 11, 24, 10, 0);
  assert.equal(formatBackupMoment(new Date(2026, 11, 24, 9, 0).toISOString(), now), 'Hoy, 09:00 hs');
  assert.equal(formatBackupMoment(new Date(2026, 11, 23, 21, 5).toISOString(), now), 'Ayer, 21:05 hs');
  assert.equal(
    formatBackupMoment(new Date(2026, 11, 15, 9, 0).toISOString(), now),
    'Martes 15 de diciembre, 09:00 hs'
  );
});
