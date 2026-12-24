import type { ParsedLine } from './chords';

/**
 * Finds which line of a song is being sung from the few words a recognizer understands. The lyrics
 * are known, so it doesn't need to hear everything: it looks for the place where the last words fit
 * best, and needs more proof the further that place is from the current line.
 */
export interface VoiceGuide {
  /** Every sung word in order, as it is compared. */
  words: string[];
  /** For each word, its line in the sheet. */
  lineOf: number[];
  /** For each word, its place among the sung lines (without chords, titles or notes). */
  rowOf: number[];
  /** How much hearing each word tells: a word that is in many lines tells little. */
  weight: Map<string, number>;
  /** The only sentences the recognizer has to tell apart. */
  phrases: string[];
}

/** "¡Digno!, (x2)" is "digno". Accents stay, because the recognizer needs them. */
export function sungText(line: string): string {
  return line
    .toLowerCase()
    .normalize('NFC')
    .replace(/\(?\b(x\s*\d+|\d+\s*x|bis)\b\)?/g, ' ')
    .replace(/[^\p{L}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Lyrics are often written without accents, and that must not matter. */
const plain = (word: string) => word.normalize('NFD').replace(/\p{M}/gu, '');

export function buildVoiceGuide(lines: ParsedLine[]): VoiceGuide {
  const words: string[] = [];
  const lineOf: number[] = [];
  const rowOf: number[] = [];
  const phrases = new Set<string>();
  const linesWith = new Map<string, Set<string>>();
  let row = 0;
  lines.forEach((line, index) => {
    // An order of the service adds lines of its own, which nobody sings
    if (line.type !== 'lyric' || line.source < 0) return;
    const text = sungText(line.text);
    if (!text) return;
    phrases.add(text);
    for (const word of text.split(' ').map(plain)) {
      words.push(word);
      lineOf.push(index);
      rowOf.push(row);
      const seen = linesWith.get(word);
      if (seen) seen.add(text);
      else linesWith.set(word, new Set([text]));
    }
    row++;
  });
  const weight = new Map(
    [...linesWith].map(([word, seen]) => [
      word,
      Math.min(1, word.length / 5) / Math.sqrt(seen.size),
    ])
  );
  return { words, lineOf, rowOf, weight, phrases: [...phrases] };
}

/** Only the last words count: the song moves on. */
const MAX_HEARD = 10;
const HEARD_FOR_MS = 9000;
/** Proof needed to move to a line close ahead, and to jump anywhere else. Set with 20 real songs. */
export const TUNING = { near: 0.8, far: 1.8, back: 0.3, perRow: 0.05, nearRows: 2, gap: 0.35 };

export interface VoiceFollower {
  /** What the recognizer understood so far in this phrase. Returns the sheet line, or null. */
  hear: (text: string, isFinal: boolean, now: number) => number | null;
  /** The person moved the sheet: go on from there. */
  moveTo: (sheetLine: number) => void;
}

export function createVoiceFollower(guide: VoiceGuide): VoiceFollower {
  const { words, rowOf, lineOf, weight } = guide;
  let past: { word: string; at: number }[] = [];
  let partial: { word: string; at: number }[] = [];
  /** Last word sung, as an index in `words`; -1 before the first one. */
  let position = -1;

  const locate = (heard: string[]): number | null => {
    const row = position < 0 ? 0 : rowOf[position];
    // Best alignment of the heard words that ends in each word of the song
    let previous = new Float64Array(words.length + 1);
    let current = new Float64Array(words.length + 1);
    for (const word of heard) {
      const value = weight.get(word) ?? 0;
      for (let j = 1; j <= words.length; j++) {
        const match = words[j - 1] === word ? previous[j - 1] + value : 0;
        current[j] = Math.max(0, match, previous[j] - TUNING.gap, current[j - 1] - TUNING.gap);
      }
      [previous, current] = [current, previous];
    }
    const last = heard[heard.length - 1];
    let best: number | null = null;
    let bestMargin = 0;
    for (let j = 0; j < words.length; j++) {
      if (words[j] !== last) continue;
      const distance = rowOf[j] - row;
      const isNear = distance >= 0 && distance <= TUNING.nearRows;
      const needed = isNear
        ? TUNING.near + distance * TUNING.perRow
        : TUNING.far + Math.min(20, Math.abs(distance)) * TUNING.perRow + (distance < 0 ? TUNING.back : 0);
      const margin = previous[j + 1] - needed;
      if (margin > bestMargin) {
        bestMargin = margin;
        best = j;
      }
    }
    return best;
  };

  return {
    hear(text, isFinal, now) {
      const heard = text.toLowerCase().split(/\s+/).filter((w) => w && w !== '[unk]').map(plain);
      // A word keeps the moment it was first heard while the phrase grows
      partial = heard.map((word, i) =>
        partial[i]?.word === word ? partial[i] : { word, at: now }
      );
      const isNew = partial.some((entry) => entry.at === now);
      const recent = [...past, ...partial].filter((e) => now - e.at < HEARD_FOR_MS).slice(-MAX_HEARD);
      if (isFinal) {
        past = recent;
        partial = [];
      }
      if (!isNew || recent.length === 0) return null;
      const found = locate(recent.map((entry) => entry.word));
      if (found === null || found === position) return null;
      position = found;
      return lineOf[found];
    },
    moveTo(sheetLine) {
      const index = lineOf.findIndex((line) => line >= sheetLine);
      position = index === -1 ? words.length - 1 : index;
      past = [];
      partial = [];
    },
  };
}
