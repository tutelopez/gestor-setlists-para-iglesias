import type { OpenSong } from '../components/SongRow';
import type { RehearsalSong, Song } from '../types';

/** Opens a rehearsal song in the atril; one that isn't in the repertoire yet opens as a draft. */
export function openStudySong(rs: RehearsalSong, songs: Song[], onOpenSong: OpenSong) {
  const saved = rs.songId ? songs.find((s) => s.id === rs.songId) : undefined;
  const song: Song = saved || {
    id: rs.id,
    groupId: rs.groupId,
    title: rs.title,
    artist: rs.artist,
    originalKey: rs.suggestedKey,
    tempo: rs.tempo,
    bpm: rs.bpm,
    youtubeUrl: rs.youtubeUrl,
    rehearsalNotes: rs.rehearsalNotes || rs.note,
    lyricsChords: rs.lyricsChords,
    timesPlayed: 0,
    createdBy: rs.proposedByUid,
    updatedAt: rs.updatedAt,
  };
  onOpenSong(song, rs.suggestedKey, null, true);
}
