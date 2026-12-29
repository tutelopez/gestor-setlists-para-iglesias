import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getNextRehearsalOccurrence } from '../../src/lib/dates.ts';
import {
  fromSundayProposal,
  isForLaterRehearsal,
  isForNextRehearsal,
  isLeftFromLastRehearsal,
  listNotice,
  missingForSetlist,
  notInRehearsal,
  songsToClose,
  turnAfter,
  withRehearsed,
} from '../../src/lib/rehearsal.ts';

const saturdays = { weekday: 6, time: '18:30' };
const at = (day: number, hour = 12) => new Date(2026, 11, day, hour);
const song = (rehearsalDate: string, extra = {}): any => ({
  id: 'r1',
  kind: 'repertoire_practice',
  songId: 's1',
  status: 'studying',
  lyricsChords: 'C',
  rehearsalDate,
  ...extra,
});

test('a postponed song leaves this rehearsal and comes back for the next one', () => {
  const thisWeek = getNextRehearsalOccurrence(saturdays, at(23));
  assert.equal(thisWeek.date, '2026-12-26');
  const postponed = song(turnAfter(song('2026-12-26'), thisWeek, at(23)));
  assert.equal(postponed.rehearsalDate, '2027-01-02');
  assert.equal(isForNextRehearsal(postponed, thisWeek), false);
  assert.equal(isForLaterRehearsal(postponed, thisWeek), true);
  assert.equal(isForNextRehearsal(postponed, getNextRehearsalOccurrence(saturdays, at(28))), true);
});

test('songs waiting for an answer, or discarded, are in no rehearsal', () => {
  const next = getNextRehearsalOccurrence(saturdays, at(23));
  for (const status of ['proposed', 'rejected', 'promoted', 'practiced']) {
    assert.equal(isForNextRehearsal(song('2026-12-26', { status }), next), false);
    assert.equal(isForLaterRehearsal(song('2027-01-02', { status }), next), false);
  }
});

test('after the rehearsal its songs are the ones to move, not those of the next one', () => {
  const now = at(26, 22);
  const next = getNextRehearsalOccurrence(saturdays, now);
  assert.equal(next.date, '2027-01-02');
  const done = song('2026-12-26');
  const upcoming = song('2027-01-02', { id: 'r2' });
  assert.equal(isLeftFromLastRehearsal(done, next, now), true);
  assert.deepEqual(songsToClose([done, upcoming], next, now), [done]);
  assert.equal(turnAfter(done, next, now), '2027-01-02');
  assert.deepEqual(songsToClose([upcoming], next, now), [upcoming]);
});

test('a rehearsal moved to another day keeps its songs, before and after the usual day', () => {
  const friday = {
    ...saturdays,
    overrideOriginalDate: '2026-12-26',
    overrideNewDate: '2026-12-25',
  };
  const monday = { ...friday, overrideNewDate: '2026-12-28' };
  for (const [config, now, date] of [
    [friday, at(23), '2026-12-25'],
    [monday, at(23), '2026-12-28'],
    [monday, at(27), '2026-12-28'], // The usual Saturday already passed
  ] as const) {
    const next = getNextRehearsalOccurrence(config, now);
    assert.equal(next.date, date);
    assert.equal(next.followingRehearsalDate, '2027-01-02');
    assert.equal(isForNextRehearsal(song('2026-12-26'), next), true);
    assert.equal(isLeftFromLastRehearsal(song('2026-12-26'), next, now), false);
    assert.equal(isForNextRehearsal(song('2027-01-02'), next), false);
  }
});

test('songs reach the setlist at the end, in the rehearsed key and without repeats', () => {
  const s1: any = { id: 's1', originalKey: 'G', vocalists: [{ name: 'Ana', key: 'A' }] };
  const s2: any = { id: 's2', originalKey: 'D' };
  const plan: any = {
    items: [
      { songId: 's0', key: 'C' },
      { songId: 's2', key: 'E' },
    ],
    crew: {},
  };
  assert.deepEqual(
    withRehearsed(plan, [
      { song: s2, key: 'D', isNew: false },
      { song: s1, key: 'F', isNew: true },
    ]),
    [
      { songId: 's0', key: 'C' },
      { songId: 's2', key: 'E' },
      { songId: 's1', key: 'F', leadVocal: 'Ana', notes: 'Estreno' },
    ]
  );
});

test('a new song needs its lyrics, and an old one must still be in the repertoire', () => {
  const songs: any[] = [{ id: 's1' }];
  assert.equal(
    missingForSetlist(song('x', { kind: 'new_song', lyricsChords: ' ' }), songs),
    'Falta la letra'
  );
  assert.equal(missingForSetlist(song('x', { kind: 'new_song' }), songs), '');
  assert.equal(missingForSetlist(song('x'), songs), '');
  assert.equal(missingForSetlist(song('x'), []), 'Ya no está en el repertorio');
});

test('a proposal sent for a Sunday becomes one for the rehearsal', () => {
  const p: any = {
    id: 'p1',
    songId: 's1',
    title: 'Digno',
    status: 'pending',
    targetServiceDate: '2026-12-27',
  };
  const known = fromSundayProposal(p, [{ id: 's1', lyricsChords: 'C' } as any]);
  assert.equal(known.status, 'proposed');
  assert.equal(known.kind, 'repertoire_practice');
  assert.equal(fromSundayProposal(p, []).kind, 'new_song');
});

const listed = (title: string, extra: Partial<RehearsalSong> = {}) =>
  ({ title, artist: 'Barak', kind: 'new_song', status: 'studying', rehearsalDate: '2027-01-02', ...extra }) as RehearsalSong;

test('a list skips the songs repeated in it, already proposed or in the rehearsal', () => {
  const current = [
    listed('Libre Soy', { songId: 'a' }),
    listed('Danzo', { status: 'proposed' }),
    listed('Digno', { status: 'rejected' }),
  ];
  const list = [
    listed('Otro nombre', { songId: 'a' }),
    listed('DANZO'),
    listed('Digno'),
    listed('Digno'),
    listed('Danzo', { artist: 'Otro' }),
  ];
  assert.deepEqual(
    notInRehearsal(list, current).map((s) => `${s.title} ${s.artist}`),
    ['Digno Barak', 'Danzo Otro']
  );
});

test('a whole list is announced once, and only for its new songs when a leader adds it', () => {
  const practice = listed('Vieja', { kind: 'repertoire_practice' });
  const notice = listNotice([listed('Uno'), practice, listed('Dos')], 'Ana');
  assert.equal(notice?.title, '2 canciones nuevas para estudiar');
  assert.equal(notice?.targetAudience, 'all');
  assert.match(notice!.body, /"Uno", "Dos"/);
  assert.equal(listNotice([practice], 'Ana'), null);
  assert.equal(listNotice([], 'Ana'), null);

  const proposed = listNotice([listed('Uno', { status: 'proposed' }), { ...practice, status: 'proposed' }], 'Ana');
  assert.equal(proposed?.targetAudience, 'leaders');
  assert.match(proposed!.body, /Ana propuso para el ensayo: "Uno", "Vieja"/);
});
