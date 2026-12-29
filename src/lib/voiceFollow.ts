import type { ParsedLine } from './chords';

/**
 * Finds which line of a song is being sung from the few words a recognizer understands. The lyrics
 * are known, so it doesn't need to hear everything: it keeps how likely every word of the song is to
 * be the one sung now, and corrects that with the time that passes and with each word understood.
 */
export interface VoiceGuide {
  /** Every sung word in order, as it is compared. */
  words: string[];
  /** For each word, its line in the sheet. */
  lineOf: number[];
  /** For each word, its place among the sung lines (without chords, titles or notes). */
  rowOf: number[];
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

/** Titles that were typed as one more line of the lyrics: "Segundo verso:", "coro...". */
const TITLE =
  /^((primer|segund|tercer|cuart|últim|ultim)[oa]? )?(intro|verso|estrofa|pre ?coro|pre ?estribillo|coro|estribillo|puente|final|interludio|instrumental)( final)?$/;

/** Lyrics are often written without accents, and that must not matter. */
const plain = (word: string) => word.normalize('NFD').replace(/\p{M}/gu, '');

export function buildVoiceGuide(lines: ParsedLine[]): VoiceGuide {
  const words: string[] = [];
  const lineOf: number[] = [];
  const rowOf: number[] = [];
  const phrases = new Set<string>();
  let row = 0;
  lines.forEach((line, index) => {
    // An order of the service adds lines of its own, which nobody sings
    if (line.type !== 'lyric' || line.source < 0) return;
    const text = sungText(line.text);
    if (!text || TITLE.test(text)) return;
    phrases.add(text);
    for (const word of text.split(' ').map(plain)) {
      words.push(word);
      lineOf.push(index);
      rowOf.push(row);
    }
    row++;
  });
  return { words, lineOf, rowOf, phrases: [...phrases] };
}

/**
 * Set with 59 real songs in three other languages, and then checked with 20 in Spanish: the line
 * sung was in view 86% of the time, against 75% when only the last words were compared.
 */
export const TUNING = {
  /** Words sung per second. Three speeds are followed at once, and the song decides. */
  speeds: [0.93, 1.4, 2.1],
  /** Without new words it goes on more slowly, and less and less as seconds go by. */
  unclear: 0.2,
  quiet: 0.5,
  quietSeconds: 20,
  /** Chance per second of singing of going to any other line: a chorus again, a part left out. */
  jump: 0.02,
  /** Chance of starting and of stopping to mishear, and of one word misheard. */
  mishear: 0.12,
  hearAgain: 0.4,
  wrongWord: 0.25,
  /** While mishearing, how often the words still follow the order of some line. */
  inPhrase: 0.5,
  /** Chance of starting at any other line instead of the first one. */
  anywhere: 0.5,
  /** Until something has been heard this clearly, the sheet waits at the start. */
  started: 0.6,
  /** How much better another line must be: little to go on, more to jump. */
  next: 0.03,
  far: 0.25,
};
/** Chance of the next word understood being the same, the next one, the second one... */
const STEPS = [0.08, 0.8, 0.05, 0.024, 0.018, 0.012, 0.01, 0.006];
/** What the sheet shows around a line, from the one before it, and how useful it is there. */
const IN_VIEW = [0.8, 1, 0.9, 0.8, 0.65, 0.4];
const NEAR_ROWS = 2;
/** Up to here a pause between words is only the singing itself. */
const PAUSE_MS = 1500;
const MAX_STEPS_BACK = 60;
/**
 * With a loud band around it, the recognizer hears a loose word now and then, and it is usually
 * wrong. Real singing gives more words than this in this time. Short words don't count.
 */
const CLEAR_MS = 30000;
const CLEAR_WORDS = 2;
const LONG_WORD = 4;

/** Moves every chance ahead by the given steps. */
function advance(from: Float64Array, steps: number[]): Float64Array {
  const last = from.length - 1;
  const to = new Float64Array(from.length);
  for (let i = 0; i <= last; i++) {
    if (from[i] < 1e-7) continue;
    for (let d = 0; d < steps.length; d++) to[Math.min(last, i + d)] += from[i] * steps[d];
  }
  return to;
}

export interface VoiceFollower {
  /** What the recognizer understood so far in this phrase. Returns the sheet line, or null. */
  hear: (text: string, isFinal: boolean, now: number) => number | null;
  /** The person moved the sheet: go on from there. */
  moveTo: (sheetLine: number) => void;
  /** Whether the words that arrive are enough to follow the song. */
  isClear: () => boolean;
}

export function createVoiceFollower(guide: VoiceGuide): VoiceFollower {
  const { words, rowOf, lineOf } = guide;
  const size = words.length;
  if (!size) return { hear: () => null, moveTo: () => {}, isClear: () => true };
  const rows = rowOf[size - 1] + 1;
  const firstOf = Array.from({ length: rows }, (_, row) => rowOf.indexOf(row));

  const times = new Map<string, number>();
  const pairs = new Map<string, number>();
  words.forEach((word, i) => {
    times.set(word, (times.get(word) ?? 0) + 1);
    if (i === 0 || rowOf[i] !== rowOf[i - 1]) return;
    const pair = `${words[i - 1]} ${word}`;
    pairs.set(pair, (pairs.get(pair) ?? 0) + 1);
  });
  const byChance = (word: string) => (times.get(word) ?? 0) / size + 1e-5;

  /** For each speed, the chance of each word being the one sung: heard well, and misheard. */
  type Belief = { well: Float64Array; badly: Float64Array }[];
  const at = (index: number): Belief =>
    TUNING.speeds.map(() => {
      const well = new Float64Array(size);
      well[index] = 1 / TUNING.speeds.length;
      return { well, badly: new Float64Array(size) };
    });

  let belief = at(0);
  // It may be turned on with the song already going
  for (const { well } of belief) {
    const share = well[0] * TUNING.anywhere;
    well[0] -= share;
    for (const first of firstOf) well[first] += share / rows;
  }
  let row = 0;
  let started = false;
  /** Nothing is marked until the singing is recognized, not even the first line. */
  let marked = false;
  let lastCall: number | null = null;
  let lastWordAt = -Infinity;
  let firstCall: number | null = null;
  /** When each long word was understood. */
  let longWords: number[] = [];
  /** Words of the phrase that is still being heard. */
  let heard: string[] = [];
  /** How it was before each step of this phrase, because the recognizer changes its mind. */
  let steps: { before: Belief; seconds: number; pace: number; words: number }[] = [];

  const pass = (seconds: number, pace: number) => {
    if (seconds * pace <= 0) return;
    const jump = 1 - Math.exp(-TUNING.jump * seconds * pace);
    belief = belief.map((layer, k) => {
      const mean = TUNING.speeds[k] * seconds * pace;
      const none = Math.exp(-mean);
      const two = (none * mean * mean) / 2;
      const ahead = [none, none * mean, two, Math.max(0, 1 - none * (1 + mean) - two)];
      const move = (from: Float64Array) => {
        const to = advance(from, ahead);
        let total = 0;
        for (let i = 0; i < size; i++) {
          total += to[i];
          to[i] *= 1 - jump;
        }
        for (const first of firstOf) to[first] += (total * jump) / rows;
        return to;
      };
      return { well: move(layer.well), badly: move(layer.badly) };
    });
  };

  const understand = (word: string, previous: string | null) => {
    const chance = byChance(word);
    const follows = previous === null ? 0 : (pairs.get(`${previous} ${word}`) ?? 0);
    const misheard =
      TUNING.inPhrase * (follows ? follows / times.get(previous!)! : 0) +
      (1 - TUNING.inPhrase) * chance;
    let total = 0;
    belief = belief.map((layer) => {
      const well = new Float64Array(size);
      const badly = new Float64Array(size);
      for (let i = 0; i < size; i++) {
        well[i] = layer.well[i] * (1 - TUNING.mishear) + layer.badly[i] * TUNING.hearAgain;
        badly[i] =
          (layer.well[i] * TUNING.mishear + layer.badly[i] * (1 - TUNING.hearAgain)) * misheard;
      }
      const next = advance(well, STEPS);
      for (let i = 0; i < size; i++) {
        next[i] *= (words[i] === word ? 1 - TUNING.wrongWord : 0) + TUNING.wrongWord * chance;
        total += next[i] + badly[i];
      }
      return { well: next, badly };
    });
    for (const layer of belief) {
      for (let i = 0; i < size; i++) {
        layer.well[i] /= total;
        layer.badly[i] /= total;
      }
    }
  };

  const isClear = () =>
    firstCall === null || lastCall! - firstCall < CLEAR_MS || longWords.length >= CLEAR_WORDS;

  /** The line that most likely leaves on screen what is sung, if it is better than this one. */
  const choose = (): number => {
    const chances = new Float64Array(rows);
    for (const { well, badly } of belief) {
      for (let i = 0; i < size; i++) chances[rowOf[i]] += well[i] + badly[i];
    }
    const worth = (candidate: number) =>
      IN_VIEW.reduce((sum, use, d) => sum + use * (chances[candidate - 1 + d] ?? 0), 0);
    const bestIn = (from: number, to: number) => {
      let best = from;
      for (let r = from + 1; r <= to; r++) if (worth(r) > worth(best)) best = r;
      return best;
    };
    const here = worth(row);
    const anywhere = bestIn(0, rows - 1);
    if (worth(anywhere) > here + TUNING.far) return anywhere;
    const near = bestIn(row, Math.min(rows - 1, row + NEAR_ROWS));
    return worth(near) > here + TUNING.next ? near : row;
  };

  return {
    hear(text, isFinal, now) {
      const all = text.toLowerCase().split(/\s+/).filter(Boolean);
      const current = all.filter((word) => word !== '[unk]').map(plain);
      const seconds = lastCall === null ? 0 : Math.min(2, (now - lastCall) / 1000);
      lastCall = now;
      firstCall ??= now;

      let same = 0;
      while (same < heard.length && same < current.length && heard[same] === current[same]) same++;
      if (same < heard.length && current.length && steps.length) {
        // It changed its mind: back to before the first word that is different
        let index = steps.length - 1;
        while (index > 0 && steps[index].words > same) index--;
        const undone = steps.splice(index);
        belief = undone[0].before;
        same = Math.min(same, undone[0].words);
        const elapsed = undone.reduce((sum, step) => sum + step.seconds * step.pace, 0);
        steps.push({ ...undone[0], seconds: elapsed, pace: 1 });
        pass(elapsed, 1);
      }

      const fresh = current.slice(same);
      if (fresh.length) lastWordAt = now;
      longWords = longWords.filter((at) => at > now - CLEAR_MS);
      for (const word of fresh) if (word.length >= LONG_WORD) longWords.push(now);
      const quiet = Math.max(0, now - lastWordAt - PAUSE_MS) / 1000;
      const pace = !started
        ? 0
        : quiet === 0
          ? 1
          : (all[all.length - 1] === '[unk]' ? TUNING.unclear : TUNING.quiet) *
            Math.exp(-quiet / TUNING.quietSeconds);
      steps.push({ before: belief, seconds, pace, words: same });
      if (steps.length > MAX_STEPS_BACK) steps.shift();
      pass(seconds, pace);
      fresh.forEach((word, i) => understand(word, current[same + i - 1] ?? null));
      heard = isFinal ? [] : current;
      if (isFinal) steps = [];

      if (!started && fresh.length) {
        const word = fresh[fresh.length - 1];
        let clear = 0;
        for (const { well } of belief) {
          for (let i = 0; i < size; i++) if (words[i] === word) clear += well[i];
        }
        started = clear > TUNING.started;
      }
      // Better still than wrong: it goes on as soon as the singing is understood again
      if (!started || !isClear()) return null;
      const next = choose();
      if (next === row && marked) return null;
      marked = true;
      row = next;
      return lineOf[firstOf[row]];
    },
    moveTo(sheetLine) {
      const index = lineOf.findIndex((line) => line >= sheetLine);
      row = index === -1 ? rows - 1 : rowOf[index];
      belief = at(firstOf[row]);
      started = true;
      marked = true;
      // What was heard before belongs to the other place
      steps = [];
    },
    isClear,
  };
}
