import { MUSICAL_KEYS } from '../types.ts';
import { analyzeSong, cleanPastedChordSheet } from './chords.ts';
import { normalizeText } from './vocals.ts';

export interface LyricsResult {
  id: number;
  trackName: string;
  artistName: string;
  plainLyrics?: string;
}

interface TrackResult {
  trackName: string;
  artistName: string;
}

export interface FoundSong {
  title: string;
  artist: string;
  lyrics?: string;
}

const MAX_RESULTS = 12;

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Respuesta ${res.status}`);
  return (await res.json()) as T;
}

/** Lyrics without chords, from LRCLIB: free, open and without a key (https://lrclib.net). */
export async function searchLyrics(query: string): Promise<LyricsResult[]> {
  if (!query.trim()) return [];
  const found = await getJson<LyricsResult[]>(
    `https://lrclib.net/api/search?q=${encodeURIComponent(query.trim())}`
  );
  return found.filter((item) => item.plainLyrics);
}

/** Published songs, from the iTunes catalog: free and without a key. */
async function searchTracks(query: string): Promise<TrackResult[]> {
  const found = await getJson<{ results?: TrackResult[] }>(
    `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=song&limit=10`
  );
  return found.results ?? [];
}

/** "Vale La Pena (En Vivo) [feat. X]" and "Vale la pena" are the same song. */
function baseTitle(title: string): string {
  const plain = normalizeText(title);
  return plain.replace(/\s*[([].*$/, '').replace(/\s+(feat|ft)\.?\s.*$/, '') || plain;
}

function sameArtist(a: string, b: string): boolean {
  const names = (text: string) =>
    normalizeText(text)
      .split(/\s*(?:,|&|\/|\bfeat\b\.?|\bft\b\.?)\s*/)
      .filter(Boolean);
  const other = names(b);
  return names(a).some((name) => other.includes(name));
}

function isSameSong(a: FoundSong, b: FoundSong): boolean {
  return baseTitle(a.title) === baseTitle(b.title) && sameArtist(a.artist, b.artist);
}

/** One row per song: the versions of an artist go together, with lyrics if there are any. */
export function mergeResults(tracks: TrackResult[], lyrics: LyricsResult[]): FoundSong[] {
  const songs: FoundSong[] = [];
  const add = (song: FoundSong) => {
    const known = songs.find((other) => isSameSong(other, song));
    if (!known) songs.push(song);
    else known.lyrics ??= song.lyrics;
  };
  tracks.forEach((t) => add({ title: t.trackName, artist: t.artistName }));
  lyrics.forEach((l) =>
    add({ title: l.trackName, artist: l.artistName, lyrics: l.plainLyrics })
  );
  return songs.slice(0, MAX_RESULTS);
}

/** Looks in both catalogs; one of them is enough. */
export async function searchSongs(query: string): Promise<FoundSong[]> {
  const [tracks, lyrics] = await Promise.allSettled([searchTracks(query), searchLyrics(query)]);
  if (tracks.status === 'rejected' && lyrics.status === 'rejected') throw tracks.reason;
  return mergeResults(
    tracks.status === 'fulfilled' ? tracks.value : [],
    lyrics.status === 'fulfilled' ? lyrics.value : []
  );
}

/** The lyrics of a chosen song. Never those of another artist's song with the same title. */
export async function findLyrics(song: FoundSong): Promise<string> {
  if (song.lyrics) return song.lyrics;
  try {
    const found = await searchLyrics(baseTitle(song.title));
    return (
      found.find((l) => isSameSong(song, { title: l.trackName, artist: l.artistName }))
        ?.plainLyrics ?? ''
    );
  } catch {
    return '';
  }
}

export function hasChords(text: string): boolean {
  return Boolean(text.trim()) && analyzeSong(text).hasChords;
}

export interface PastedSheet {
  lyrics: string;
  key?: string;
}

/** What was copied from a chords site, or null when it has no chords. */
export function readPastedSheet(text: string): PastedSheet | null {
  const { cleaned, detectedKey } = cleanPastedChordSheet(text);
  const { hasChords: found, estimatedKey } = analyzeSong(cleaned);
  if (!found) return null;
  const key = detectedKey ?? estimatedKey ?? '';
  return {
    lyrics: cleaned,
    key: (MUSICAL_KEYS as readonly string[]).includes(key) ? key : undefined,
  };
}

/** Both sites only offer their search page: they have no API and don't allow taking their content. */
export function chordSites(title: string, artist: string): { name: string; href: string }[] {
  // Neither finds "Vale La Pena (En Vivo) Living & Casa Sounds"
  const song = title.replace(/\s*[([].*$/, '').trim() || title.trim();
  const singer = artist.split(/\s*(?:,|&|\bfeat\b|\bft\b)/i)[0].trim();
  return [
    {
      name: 'Cifra Club',
      href: `https://www.cifraclub.com/?q=${encodeURIComponent(`${song} ${singer}`.trim())}`,
    },
    {
      // It searches in the titles, so the artist would leave it without results
      name: 'La Cuerda',
      href: `https://acordes.lacuerda.net/busca.php?canc=1&exp=${encodeURIComponent(song || singer)}`,
    },
  ];
}
