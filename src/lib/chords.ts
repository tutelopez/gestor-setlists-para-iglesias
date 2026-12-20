import type { SongAnalysis } from '../types';

const SHARP_NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_NOTES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const FLAT_PREFERRED_KEYS = new Set(['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm', 'Ebm']);

const NOTE_TO_INDEX: Record<string, number> = {
  C: 0, 'B#': 0,
  'C#': 1, Db: 1,
  D: 2,
  'D#': 3, Eb: 3,
  E: 4, Fb: 4,
  F: 5, 'E#': 5,
  'F#': 6, Gb: 6,
  G: 7,
  'G#': 8, Ab: 8,
  A: 9,
  'A#': 10, Bb: 10,
  B: 11, Cb: 11,
};

// Matches valid guitar/piano chord tokens like C, C#m7, Gadd9, E/G#, Fmaj7, Bbdim, Dsus4, Am(9)
const CHORD_TOKEN_RE = /^([A-G])(#|b)?(m|min|maj|dim|aug|sus|add)?([0-9]{0,2})(sus[24]|add[0-9]{1,2}|maj[0-9]|dim[0-9]?|aug|\([#b0-9+]+\))?(\/([A-G])(#|b)?)?$/;

export function isChordToken(token: string): boolean {
  const clean = token.trim().replace(/^[\[(|]+|[\])|,.;:]+$/g, '');
  if (!clean || clean.length > 14) return false;
  return CHORD_TOKEN_RE.test(clean);
}

export function isChordLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  // Ignore section headers like [Coro], Verso 1:, Puente:
  if (/^\[.+\]$/.test(trimmed)) return false;
  if (/^(intro|verso|estrofa|coro|pre-?coro|puente|bridge|outro|final|interludio|tag|instrumental)\b/i.test(trimmed)) {
    return false;
  }
  const tokens = trimmed.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return false;
  let chordHits = 0;
  for (const t of tokens) {
    if (isChordToken(t)) chordHits++;
  }
  // A line is treated as a chord line if at least 60% of tokens are valid chords
  return chordHits > 0 && chordHits / tokens.length >= 0.6;
}

export function transposeNote(note: string, semitones: number, useFlats = false): string {
  const idx = NOTE_TO_INDEX[note];
  if (idx === undefined) return note;
  const nextIdx = ((idx + semitones) % 12 + 12) % 12;
  return useFlats ? FLAT_NOTES[nextIdx] : SHARP_NOTES[nextIdx];
}

export function transposeChord(chord: string, semitones: number, useFlats = false): string {
  if (semitones === 0) return chord;
  const match = chord.match(/^([^A-G]*)([A-G](?:#|b)?)([^/\s]*)(\/([A-G](?:#|b)?))?(.*)$/);
  if (!match) return chord;
  const [, prefix, root, quality, , bass, suffix] = match;
  const newRoot = transposeNote(root, semitones, useFlats);
  const newBass = bass ? `/${transposeNote(bass, semitones, useFlats)}` : '';
  return `${prefix}${newRoot}${quality}${newBass}${suffix}`;
}

export function transposeKey(key: string, semitones: number): string {
  if (!key) return 'C';
  const isMinor = key.endsWith('m');
  const root = isMinor ? key.slice(0, -1) : key;
  const idx = NOTE_TO_INDEX[root];
  if (idx === undefined) return key;
  const nextIdx = ((idx + semitones) % 12 + 12) % 12;
  const useFlats = FLAT_PREFERRED_KEYS.has(key) || (semitones < 0 && SHARP_NOTES[nextIdx].includes('#'));
  const nextRoot = useFlats ? FLAT_NOTES[nextIdx] : SHARP_NOTES[nextIdx];
  return isMinor ? `${nextRoot}m` : nextRoot;
}

export function getSemitoneDiff(fromKey: string, toKey: string): number {
  const r1 = fromKey.replace(/m$/, '');
  const r2 = toKey.replace(/m$/, '');
  const i1 = NOTE_TO_INDEX[r1];
  const i2 = NOTE_TO_INDEX[r2];
  if (i1 === undefined || i2 === undefined) return 0;
  let diff = (i2 - i1) % 12;
  if (diff > 6) diff -= 12;
  if (diff < -6) diff += 12;
  return diff;
}

/**
 * Converts ChordPro inline format `[G]Cuan grande es [Em]Dios` to standard
 * two-line CifraClub format if detected.
 */
export function normalizeChordPro(text: string): string {
  const lines = text.split('\n');
  const out: string[] = [];
  const inlineChordRe = /\[([A-G](?:#|b)?[^\]]*)\]/g;

  for (const line of lines) {
    const matches = [...line.matchAll(inlineChordRe)];
    if (matches.length > 0 && matches.some((m) => isChordToken(m[1]))) {
      let chordLine = '';
      let lyricLine = '';
      let lastIndex = 0;
      for (const m of matches) {
        const idx = m.index ?? 0;
        const chunk = line.slice(lastIndex, idx);
        lyricLine += chunk;
        while (chordLine.length < lyricLine.length) chordLine += ' ';
        chordLine += m[1] + ' ';
        lastIndex = idx + m[0].length;
      }
      lyricLine += line.slice(lastIndex);
      out.push(chordLine.trimEnd());
      if (lyricLine.trim()) out.push(lyricLine);
    } else {
      out.push(line);
    }
  }
  return out.join('\n');
}

export interface ParsedLine {
  type: 'chord' | 'section' | 'lyric' | 'blank';
  text: string;
}

export function parseAndTransposeLyrics(rawText: string, semitones: number, targetKey?: string): ParsedLine[] {
  const normalized = normalizeChordPro(rawText || '');
  const useFlats = targetKey ? FLAT_PREFERRED_KEYS.has(targetKey) : false;

  return normalized.split('\n').map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return { type: 'blank', text: '' };
    if (
      /^\[.+\]$/.test(trimmed) ||
      /^(intro|verso|estrofa|coro|pre-?coro|puente|bridge|outro|final|interludio|tag|instrumental)(\s*\d*)?:?$/i.test(trimmed)
    ) {
      return { type: 'section', text: line };
    }
    if (isChordLine(line)) {
      const transposed = line.replace(/\S+/g, (token) =>
        isChordToken(token) ? transposeChord(token, semitones, useFlats) : token
      );
      return { type: 'chord', text: transposed };
    }
    return { type: 'lyric', text: line };
  });
}

// Diatonic chord sets for key estimation
const MAJOR_SCALE_INTERVALS = [0, 2, 4, 5, 7, 9, 11];
const MAJOR_SCALE_MINOR_DEGREES = new Set([2, 4, 9]); // ii, iii, vi

export function analyzeSong(rawText: string): SongAnalysis {
  const parsed = parseAndTransposeLyrics(rawText, 0);
  const chordFreq = new Map<string, number>();
  const uniqueChords: string[] = [];
  const sections: string[] = [];
  let chordLines = 0;
  let lyricLines = 0;

  for (const line of parsed) {
    if (line.type === 'section') {
      sections.push(line.text.replace(/^\[|\]$/g, '').replace(/:$/, '').trim());
    } else if (line.type === 'chord') {
      chordLines++;
      const tokens = line.text.trim().split(/\s+/);
      for (const t of tokens) {
        const clean = t.replace(/^[\[(|]+|[\])|,.;:]+$/g, '');
        if (isChordToken(clean)) {
          if (!chordFreq.has(clean)) uniqueChords.push(clean);
          chordFreq.set(clean, (chordFreq.get(clean) ?? 0) + 1);
        }
      }
    } else if (line.type === 'lyric') {
      lyricLines++;
    }
  }

  // Estimate key by scoring how well detected chords fit each major key (and relative minor)
  let estimatedKey: string | null = null;
  if (uniqueChords.length > 0) {
    let bestScore = -1;
    let bestKey = 'C';
    const firstChord = uniqueChords[0];

    for (let rootIdx = 0; rootIdx < 12; rootIdx++) {
      let score = 0;
      const majorDegrees = new Set(MAJOR_SCALE_INTERVALS.map((iv) => (rootIdx + iv) % 12));
      for (const [chord, count] of chordFreq.entries()) {
        const m = chord.match(/^([A-G](?:#|b)?)(m(?!aj))?/);
        if (!m) continue;
        const cIdx = NOTE_TO_INDEX[m[1]];
        const isMin = Boolean(m[2]);
        if (cIdx === undefined) continue;
        if (majorDegrees.has(cIdx)) {
          const interval = (cIdx - rootIdx + 12) % 12;
          const expectsMinor = MAJOR_SCALE_MINOR_DEGREES.has(interval);
          score += expectsMinor === isMin ? count * 2 : count * 0.5;
        }
      }
      // Slight bonus if first chord matches tonic or relative minor
      const firstMatch = firstChord.match(/^([A-G](?:#|b)?)(m(?!aj))?/);
      if (firstMatch) {
        const fIdx = NOTE_TO_INDEX[firstMatch[1]];
        if (fIdx === rootIdx && !firstMatch[2]) score += 2.5;
        if (fIdx === (rootIdx + 9) % 12 && firstMatch[2]) score += 2;
      }

      if (score > bestScore) {
        bestScore = score;
        const candidateMajor = SHARP_NOTES[rootIdx];
        const relMinorIdx = (rootIdx + 9) % 12;
        const relMinor = `${SHARP_NOTES[relMinorIdx]}m`;
        // If first chord is the relative minor, prefer minor key label
        if (firstMatch && NOTE_TO_INDEX[firstMatch[1]] === relMinorIdx && firstMatch[2]) {
          bestKey = relMinor;
        } else {
          bestKey = candidateMajor;
        }
      }
    }
    estimatedKey = bestKey;
  }

  const estimatedMinutes = Math.max(2, Math.min(9, Math.round((lyricLines / 8) * 10) / 10));

  return {
    chords: uniqueChords,
    chordCount: uniqueChords.length,
    estimatedKey,
    sections,
    chordLines,
    lyricLines,
    estimatedMinutes,
    hasChords: uniqueChords.length > 0,
  };
}

export interface ExternalLyricsResult {
  id: number;
  trackName: string;
  artistName: string;
  albumName?: string;
  duration?: number;
  plainLyrics?: string;
}

/**
 * Free, open, no-API-key lyrics search via LRCLIB (https://lrclib.net).
 * Provides a clean foundation for future chord-provider integrations.
 */
export async function searchFreeLyricsApi(query: string): Promise<ExternalLyricsResult[]> {
  const q = query.trim();
  if (!q) return [];
  const res = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) throw new Error('No se pudo consultar el buscador de letras.');
  const data = (await res.json()) as ExternalLyricsResult[];
  return data.filter((item) => Boolean(item.plainLyrics)).slice(0, 8);
}
