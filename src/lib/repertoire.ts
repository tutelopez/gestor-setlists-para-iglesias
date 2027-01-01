import type { Song, SongTempo } from '../types.ts';
import { isChordLine, parseNoteLine } from './chords.ts';
import { normalizeText } from './vocals.ts';

/** What the list of songs is showing. It outlives the list while a song is open. */
export interface SongListFilters {
  query: string;
  tempo: 'all' | SongTempo;
  voice: string;
  tag: string;
  pending: '' | 'any' | PendingReason;
  sortBy: 'az' | 'least';
}

export const NO_FILTERS: SongListFilters = {
  query: '',
  tempo: 'all',
  voice: '',
  tag: '',
  pending: '',
  sortBy: 'az',
};

/** "incomplete": chords or part of the lyrics are missing. "review": there is a doubt to settle. */
export type PendingReason = 'incomplete' | 'review';

// The songs of the scanned songbook say what they lack at the end of the title
const MARK_RE = /\s*\(\s*((?:incomplet[oa]|revisar)(?:\s*[,y/]\s*(?:incomplet[oa]|revisar))*)\s*\)\s*$/i;

export function pendingReasons(song: Pick<Song, 'title' | 'lyricsChords'>): PendingReason[] {
  const mark = song.title.match(MARK_RE)?.[1].toLowerCase() || '';
  const reasons: PendingReason[] = [];
  if (mark.includes('incomplet') || !song.lyricsChords?.trim()) reasons.push('incomplete');
  if (mark.includes('revisar')) reasons.push('review');
  return reasons;
}

/** The title without "(incompleto, revisar)". */
export const withoutMark = (title: string) => title.replace(MARK_RE, '').trim();

/** Only words: a search finds "santo, santo" as "santo santo", and hidden characters don't count. */
const words = (text: string) =>
  normalizeText(text.replace(/\p{Cf}/gu, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' '));

interface LyricIndex {
  text: string;
  lines: { text: string; start: number }[];
}

// Songs are not changed in place, so each one is read only once
const indexes = new WeakMap<Song, LyricIndex>();

function lyricIndex(song: Song): LyricIndex {
  let index = indexes.get(song);
  if (!index) {
    index = { text: '', lines: [] };
    for (const raw of (song.lyricsChords || '').split('\n')) {
      const text = raw.replace(/\p{Cf}/gu, '').trim();
      if (!text || /^\[[^\]]+\]$/.test(text) || parseNoteLine(text) || isChordLine(text)) continue;
      const sung = text.replace(/\[[^\]]*\]/g, ''); // [G] inside a word
      const found = words(sung);
      if (!found) continue;
      index.lines.push({ text: sung.replace(/^[\s/]+|[\s/]+$/g, ''), start: index.text.length });
      index.text += `${found} `;
    }
    indexes.set(song, index);
  }
  return index;
}

/** The line where those words are sung, also when the phrase goes on in the next line. */
export function findLyric(song: Song, query: string): string | undefined {
  const wanted = words(query);
  if (wanted.length < 3) return undefined; // Almost every song has any two letters
  const { text, lines } = lyricIndex(song);
  // From the start of a word, as it is typed
  const at = ` ${text}`.indexOf(` ${wanted}`);
  return at < 0 ? undefined : lines.filter((line) => line.start <= at).pop()?.text;
}
