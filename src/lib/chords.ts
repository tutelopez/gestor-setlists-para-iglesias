import type { PersonalNote, SongAnalysis } from '../types';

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

// Matches C, C#m7, Gadd9, E/G#, Fmaj7, Bbdim, Dsus4, Am(9), and also C7M, Bm7(b5), C°, C6/9, C7#9
const CHORD_TOKEN_RE =
  /^[A-G][#b]?(?:m(?:in)?(?![a-z])|m?[Mm]aj|m?M|min|dim|aug|sus|add|[°ºø+])?(?:(?:maj|M|sus|add|dim|[#b])?[0-9]{1,2}[M+°º]?|sus|aug|\/[0-9]{1,2}|\((?:maj|M|sus|add|[#b0-9+\-,/])+\)?)*(?:\/[A-G][#b]?)?$/;

/**
 * Text pasted from other apps brings characters that take no room on the screen, such as U+200B.
 * One of them is enough for "Am" not to be read as a chord. Emoji need theirs to stay whole.
 */
const HIDDEN_CHARS_RE =
  /[\p{Cf}\u034f\u115f\u1160\u3164\ufe00-\ufe0f\u0000-\u0008\u000e-\u001f\u007f-\u009f]/gu;

function cleanCharacters(text: string): string {
  return text
    .split('\n')
    .map((line) =>
      /\p{Extended_Pictographic}/u.test(line) ? line : line.replace(HIDDEN_CHARS_RE, '')
    )
    .join('\n')
    .replace(/♯/g, '#')
    .replace(/♭/g, 'b');
}

/** The chord without what surrounds it in the sheet: "(Am)" is "Am", and "Bm7(b5)" stays whole. */
export function cleanChord(token: string): string {
  const clean = token.trim().replace(/^[\[(|]+|[\])|,.;:]+$/g, '');
  return clean.includes('(') && !clean.includes(')') ? `${clean})` : clean;
}

export function isChordToken(token: string): boolean {
  const clean = token.trim().replace(/^[\[(|]+|[\])|,.;:]+$/g, '');
  if (!clean || clean.length > 14) return false;
  return CHORD_TOKEN_RE.test(clean);
}

/** The chords in one word of a chord line: "C-G-Am" has three; empty when it is not only chords. */
export function chordsIn(token: string): string[] {
  if (isChordToken(token)) return [token];
  const parts = token.split(/[-–—|,>]+/).filter(Boolean);
  return parts.length > 0 && parts.every(isChordToken) ? parts : [];
}

/** Bars, dashes and repeats that are written between chords: "|", "-", "%", "x2", "(x2)". */
const isChordMark = (token: string) => /^(?:[-–—|/%.:>]+|\(?(?:x\d+|\d+x)\)?)$/i.test(token);

export function isChordLine(rawLine: string): boolean {
  const trimmed = cleanCharacters(rawLine)
    .trim()
    // "Intro: Am F G" has the chords after the name of the part
    .replace(/^(?:intro|outro|final|interludio|puente|instrumental)(?:\s*\d+)?\s*:\s*(?=\S)/i, '');
  if (!trimmed) return false;
  // Ignore section headers like [Coro], Verso 1:, Puente:
  if (/^\[.+\]$/.test(trimmed)) return false;
  if (/^(intro|verso|estrofa|coro|pre-?coro|puente|bridge|outro|final|interludio|tag|instrumental)\b/i.test(trimmed)) {
    return false;
  }
  const tokens = trimmed.split(/\s+/).filter((token) => !isChordMark(token));
  const chordHits = tokens.filter((token) => chordsIn(token).length > 0).length;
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
  const match = chord.match(/^([^A-G]*)([A-G][#b]?)(.*?)(\/([A-G][#b]?))?([^A-Za-z0-9#]*)$/);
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
    if (parseNoteLine(line)) {
      out.push(line);
      continue;
    }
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

/**
 * A note for the band is one more line of the lyrics, so it is saved, proposed and backed up with
 * the song: `{nota: Arreglo A-B-C}`. Its chords follow the key, unless it is `{nota fija: ...}`.
 */
export interface SongNote {
  text: string;
  fixed: boolean;
}

const NOTE_LINE_RE = /^\{nota(\s+fija)?\s*:\s*(.*\S)\s*\}$/i;

export function parseNoteLine(line: string): SongNote | null {
  const match = line.trim().match(NOTE_LINE_RE);
  return match ? { text: match[2], fixed: Boolean(match[1]) } : null;
}

export function formatNoteLine(note: SongNote): string {
  return `{nota${note.fixed ? ' fija' : ''}: ${note.text.replace(/\s+/g, ' ').trim()}}`;
}

/**
 * Splits a note into plain text and chords. A single letter alone is a word ("A la cuenta de 3")
 * and only counts as a chord next to another one ("A-B-C").
 */
export function splitNoteChords(text: string): { text: string; chord: boolean }[] {
  const parts = text.split(/(\s*[-–—|,>→]\s*|\s+)/);
  const isChord = (idx: number) => isChordToken(parts[idx] ?? '');
  return parts
    .map((part, idx) => ({
      text: part,
      chord:
        idx % 2 === 0 &&
        isChord(idx) &&
        (!/^[(]?[A-G][).:;]*$/.test(part) || isChord(idx - 2) || isChord(idx + 2)),
    }))
    .filter((part) => part.text);
}

export function transposeNoteText(text: string, semitones: number, useFlats = false): string {
  return splitNoteChords(text)
    .map((part) => (part.chord ? transposeChord(part.text, semitones, useFlats) : part.text))
    .join('');
}

export function prefersFlats(key?: string): boolean {
  return key ? FLAT_PREFERRED_KEYS.has(key) : false;
}

/** Adds a note above a line of the lyrics, or at the end when the line doesn't exist. */
export function insertNote(rawText: string, lineIndex: number, note: SongNote): string {
  const lines = rawText.split('\n');
  lines.splice(lineIndex, 0, formatNoteLine(note));
  return lines.join('\n');
}

/** Changes the note in a line, or removes it when there is no new note. */
export function replaceNote(rawText: string, lineIndex: number, note: SongNote | null): string {
  const lines = rawText.split('\n');
  if (!parseNoteLine(lines[lineIndex] ?? '')) return rawText;
  lines.splice(lineIndex, 1, ...(note ? [formatNoteLine(note)] : []));
  return lines.join('\n');
}

export interface ParsedLine {
  type: 'chord' | 'section' | 'lyric' | 'blank' | 'note';
  /** As it is saved in the song: joining the lines gives back the lyrics. */
  text: string;
  /** Line of the original text it comes from. */
  source: number;
  note?: SongNote;
  /** Set when the note belongs to the person using the app, not to the song. */
  personal?: PersonalNote;
}

export function parseAndTransposeLyrics(rawText: string, semitones: number, targetKey?: string): ParsedLine[] {
  const useFlats = prefersFlats(targetKey);

  const parseLine = (line: string): Omit<ParsedLine, 'source'> => {
    const trimmed = line.trim();
    if (!trimmed) return { type: 'blank', text: '' };
    const saved = parseNoteLine(line);
    if (saved) {
      const note = saved.fixed
        ? saved
        : { ...saved, text: transposeNoteText(saved.text, semitones, useFlats) };
      return { type: 'note', text: formatNoteLine(note), note };
    }
    if (
      /^\[.+\]$/.test(trimmed) ||
      /^(intro|verso|estrofa|coro|pre-?coro|puente|bridge|outro|final|interludio|tag|instrumental)(\s*\d*)?:?$/i.test(trimmed)
    ) {
      return { type: 'section', text: line };
    }
    if (isChordLine(line)) {
      const transpose = (chord: string) => transposeChord(chord, semitones, useFlats);
      const transposed = line.replace(/\S+/g, (token) => {
        if (isChordToken(token)) return transpose(token);
        return chordsIn(token).length > 0 ? token.replace(/[^-–—|,>]+/g, transpose) : token;
      });
      return { type: 'chord', text: transposed };
    }
    return { type: 'lyric', text: line };
  };

  return cleanCharacters(rawText || '').split('\n').flatMap((raw, source) =>
    // One line with the chords inside becomes two
    normalizeChordPro(raw)
      .split('\n')
      .map((line) => ({ ...parseLine(line), source }))
  );
}

/** Every chord of the sheet once, in the order in which they appear. */
export function chordsOf(lines: ParsedLine[]): string[] {
  const names = lines
    .filter((line) => line.type === 'chord')
    .flatMap((line) => line.text.trim().split(/\s+/).flatMap(chordsIn).map(cleanChord));
  return [...new Set(names)];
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
      for (const t of tokens.flatMap(chordsIn)) {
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

const LATIN_ROOTS: Record<string, string> = {
  DO: 'C', RE: 'D', MI: 'E', FA: 'F', SOL: 'G', LA: 'A', SI: 'B',
};
const LATIN_NOTE_RE = /^(DO|RE|MI|FA|SOL|LA|SI)(#|b)?(.*)$/;

/** "LAm7" is "Am7" and "SOL/SI" is "G/B"; null when it is not a chord. */
function latinChord(token: string): string | null {
  const [, open, body, close] = token.match(/^([[(|]*)(.*?)([\])|,.;:]*)$/)!;
  const names = body.split('/').map((part) => {
    const match = part.match(LATIN_NOTE_RE);
    return match ? LATIN_ROOTS[match[1]] + (match[2] ?? '') + match[3] : part;
  });
  const chord = names.join('/');
  return chord !== body && isChordToken(chord) ? open + chord + close : null;
}

/** LaCuerda writes a quick run of chords as "do/sim/lam". */
function latinRun(token: string): string | null {
  const chords = token.split('/').map((part) => {
    const match = part.match(/^(do|re|mi|fa|sol|la|si)(.*)$/);
    return match ? latinChord(match[1].toUpperCase() + match[2]) : null;
  });
  return chords.length > 1 && chords.every(Boolean) ? chords.join(' ') : null;
}

/** Writes DO, REm, SOL7 as C, Dm, G7, each one still above its syllable. */
export function latinToLetterChords(text: string): string {
  return text
    .split('\n')
    .map((line) => {
      const tokens = line.trim().split(/\s+/);
      const convert = (token: string) => latinChord(token) ?? latinRun(token);
      const chords = tokens.filter((token) => convert(token) || isChordToken(token));
      if (!tokens.some(convert) || chords.length / tokens.length < 0.6) return line;
      return line
        .replace(/\S+/g, (token) => (convert(token) ?? token).padEnd(token.length))
        .trimEnd();
    })
    .join('\n');
}

/**
 * Cleans text pasted from CifraClub, LaCuerda.net, or ChordPro files:
 * - Removes guitar tab lines (e|---, B|---) and CifraClub header noise (Tom:, Afinação:, Capotraste)
 * - Writes DO, REm, SOL (LaCuerda) as C, Dm, G
 * - Normalizes ChordPro inline `[G]Letra` to standard two-line chord sheets
 * - Collapses excessive blank lines
 */
export function cleanPastedChordSheet(raw: string): {
  cleaned: string;
  detectedTitle?: string;
  detectedArtist?: string;
  detectedKey?: string;
} {
  let detectedTitle: string | undefined;
  let detectedArtist: string | undefined;
  let detectedKey: string | undefined;

  const lines = cleanCharacters(raw.replace(/\r\n/g, '\n')).split('\n');
  const filtered: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();

    // ChordPro metadata directives: {title: ...}, {artist: ...}, {key: ...}
    const dirMatch = trimmed.match(/^\{(title|t|subtitle|st|artist|key|c|comment):\s*(.+)\}$/i);
    if (dirMatch) {
      const key = dirMatch[1].toLowerCase();
      const val = dirMatch[2].trim();
      if (key === 'title' || key === 't') detectedTitle = val;
      else if (key === 'artist' || key === 'subtitle' || key === 'st') detectedArtist = val;
      else if (key === 'key') detectedKey = val;
      else if (key === 'c' || key === 'comment') filtered.push(`[${val}]`);
      continue;
    }

    // CifraClub / LaCuerda header noise
    const tomMatch = trimmed.match(
      /^(?:tom|tono|tonalidad|key)\s*:\s*((?:DO|RE|MI|FA|SOL|LA|SI|[A-G])(?:#|b)?m?)(?![a-z])/i
    );
    if (tomMatch) {
      const [, root, rest] = tomMatch[1].match(/^(.*?)([#b]?m?)$/)!;
      detectedKey = (LATIN_ROOTS[root.toUpperCase()] ?? root.toUpperCase()) + rest;
      continue;
    }
    if (/^(afina[cç][aã]o|capotraste|capo|cifra club|lacuerda\.net|enviado por|revis[aã]o)/i.test(trimmed)) {
      continue;
    }
    // Strip ASCII guitar tab lines like `E|---3--5---|`
    if (/^[eBGDAE]\|[-0-9hbp/\\~x|\s]+$/i.test(trimmed)) {
      continue;
    }

    filtered.push(line.replace(/\s+$/, ''));
  }

  const normalized = normalizeChordPro(latinToLetterChords(filtered.join('\n')))
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { cleaned: normalized, detectedTitle, detectedArtist, detectedKey };
}

