import type { RehearsalSong, ServicePlan, Song, SongProposal } from '../types.ts';
import { addDaysISO, toISODate, type ComputedNextRehearsal } from './dates.ts';
import { buildServiceItem } from './vocals.ts';

type Turn = Pick<ComputedNextRehearsal, 'date' | 'followingRehearsalDate'>;
type Dated = Pick<RehearsalSong, 'status' | 'rehearsalDate'>;

/** Accepted songs for the coming rehearsal, with those still open from earlier ones. */
export function isForNextRehearsal(rs: Dated, next: Turn): boolean {
  return rs.status === 'studying' && rs.rehearsalDate < next.followingRehearsalDate;
}

/** Accepted songs that the leader left for a later rehearsal. */
export function isForLaterRehearsal(rs: Dated, next: Turn): boolean {
  return rs.status === 'studying' && !isForNextRehearsal(rs, next);
}

/** Songs whose rehearsal already happened and that nobody moved to a service yet. */
export function isLeftFromLastRehearsal(rs: Dated, next: Turn, now = new Date()): boolean {
  return (
    rs.status === 'studying' &&
    rs.rehearsalDate <= toISODate(now) &&
    rs.rehearsalDate < next.date &&
    rs.rehearsalDate < addDaysISO(next.followingRehearsalDate, -7)
  );
}

/** The songs to choose from for a setlist: the last rehearsal's, or else the coming one's. */
export function songsToClose<T extends Dated>(songs: T[], next: Turn, now = new Date()): T[] {
  const left = songs.filter((rs) => isLeftFromLastRehearsal(rs, next, now));
  return left.length > 0 ? left : songs.filter((rs) => isForNextRehearsal(rs, next));
}

/** Date of the rehearsal after the one a song was in. */
export function turnAfter(rs: Dated, next: Turn, now = new Date()): string {
  return isLeftFromLastRehearsal(rs, next, now) ? next.date : next.followingRehearsalDate;
}

/** Why a rehearsed song can't go to a setlist yet, or '' when it can. */
export function missingForSetlist(rs: RehearsalSong, songs: Song[]): string {
  if (rs.kind === 'new_song') return rs.lyricsChords.trim() ? '' : 'Falta la letra';
  return songs.some((s) => s.id === rs.songId) ? '' : 'Ya no está en el repertorio';
}

/** Adds rehearsed songs at the end of a setlist, in the key they were rehearsed in. */
export function withRehearsed(
  plan: Pick<ServicePlan, 'items' | 'crew'>,
  rehearsed: { song: Song; key: string; isNew: boolean }[]
): ServicePlan['items'] {
  const items = [...plan.items];
  for (const { song, key, isNew } of rehearsed) {
    if (items.some((i) => i.songId === song.id)) continue;
    items.push({
      ...buildServiceItem(song, plan.crew?.['Voz principal']),
      key,
      ...(isNew ? { notes: 'Estreno' } : {}),
    });
  }
  return items;
}

/** A proposal sent with the earlier "for Sunday" form, seen as a proposal for the rehearsal. */
export function fromSundayProposal(p: SongProposal, songs: Song[]): RehearsalSong {
  const song = songs.find((s) => s.id === p.songId);
  return {
    id: p.id,
    groupId: p.groupId,
    kind: song ? 'repertoire_practice' : 'new_song',
    songId: song?.id,
    title: p.title,
    artist: p.artist,
    suggestedKey: p.suggestedKey,
    tempo: p.tempo,
    bpm: song?.bpm,
    youtubeUrl: p.youtubeUrl,
    lyricsChords: song?.lyricsChords || '',
    note: p.note,
    rehearsalDate: p.targetServiceDate,
    postponedCount: 0,
    status: 'proposed',
    votes: p.votes || [],
    proposedByUid: p.proposedByUid,
    proposedByName: p.proposedByName,
    createdAt: p.createdAt,
    updatedAt: p.createdAt,
  };
}
