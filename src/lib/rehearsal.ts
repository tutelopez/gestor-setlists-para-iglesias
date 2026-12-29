import type {
  NotificationAudience,
  NotificationCategory,
  RehearsalSong,
  ServicePlan,
  Song,
  SongProposal,
} from '../types.ts';
import { addDaysISO, toISODate, type ComputedNextRehearsal } from './dates.ts';
import { buildServiceItem, normalizeText } from './vocals.ts';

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

export type RehearsalSongInput = Pick<
  RehearsalSong,
  'kind' | 'songId' | 'title' | 'artist' | 'suggestedKey' | 'tempo' | 'bpm' | 'youtubeUrl' | 'note'
> & { lyricsChords?: string };

type Named = Pick<RehearsalSong, 'songId' | 'title' | 'artist'>;

function isSameSong(a: Named, b: Named): boolean {
  if (a.songId && b.songId) return a.songId === b.songId;
  return (
    normalizeText(a.title) === normalizeText(b.title) &&
    normalizeText(a.artist) === normalizeText(b.artist)
  );
}

/** The songs of a list that are not repeated in it, nor already proposed or in the rehearsal. */
export function notInRehearsal<T extends Named>(
  list: T[],
  current: (Named & Pick<RehearsalSong, 'status'>)[]
): T[] {
  const open = current.filter((rs) => rs.status === 'proposed' || rs.status === 'studying');
  return list.filter(
    (song, i) =>
      !open.some((rs) => isSameSong(rs, song)) &&
      !list.slice(0, i).some((before) => isSameSong(before, song))
  );
}

/** One notice for a whole list. Repertoire songs that a leader adds are not announced. */
export function listNotice(
  saved: RehearsalSong[],
  author: string
): {
  title: string;
  body: string;
  targetAudience: NotificationAudience;
  category: NotificationCategory;
} | null {
  const accepted = saved[0]?.status === 'studying';
  const songs = accepted ? saved.filter((rs) => rs.kind === 'new_song') : saved;
  if (songs.length === 0) return null;
  const names = songs.map((rs) => `"${rs.title}"`).join(', ');
  const many = songs.length > 1;
  return accepted
    ? {
        title: many
          ? `${songs.length} canciones nuevas para estudiar`
          : `Canción nueva para estudiar · ${songs[0].title}`,
        body: `Para el ensayo del ${songs[0].rehearsalDate}: ${names}. ¡A estudiar en casa!`,
        targetAudience: 'all',
        category: 'all_new_study_song',
      }
    : {
        title: many ? `${songs.length} canciones propuestas` : 'Nueva canción propuesta',
        body: `${author} propuso para el ensayo: ${names}.`,
        targetAudience: 'leaders',
        category: 'leader_new_proposal',
      };
}
