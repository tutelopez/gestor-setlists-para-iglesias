import { cleanChord, transposeNote } from './chords.ts';

/** A note of a chord: how far it is from the root, and as which degree it is written. */
interface Tone {
  semitones: number;
  degree: number;
  /** The guitar has six strings: this one can be left out when there is no room. */
  optional?: boolean;
}

export interface ChordInfo {
  root: string;
  bass?: string;
  tones: Tone[];
}

const pitchClass = (note: string) => {
  const natural = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[note[0]] ?? 0;
  return (natural + (note[1] === '#' ? 1 : note[1] === 'b' ? -1 : 0) + 12) % 12;
};

const EXTENSIONS: Record<number, number> = { 9: 14, 11: 17, 13: 21 };

/** The notes that the chord's name asks for, or null when the name is not understood. */
export function readChord(name: string): ChordInfo | null {
  const match = cleanChord(name).match(/^([A-G][#b]?)(.*?)(?:\/([A-G][#b]?))?$/);
  if (!match) return null;
  const [, root, written, bass] = match;

  let third: Tone | null = { semitones: 4, degree: 3 };
  let fifth: Tone | null = { semitones: 7, degree: 5 };
  let seventh: Tone | null = null;
  let isDim = false;
  const added = new Map<number, Tone>();
  const add = (degree: number, semitones: number, optional = false) =>
    added.set(degree, { semitones, degree, optional });

  // "m7(b5)", "7(9,13)" and "6/9": what is inside or after the slash is added to the rest
  let rest = written.replace(/[(,]/g, '/').replace(/\)/g, '');
  if (rest === '5') {
    third = null;
    rest = '';
  }
  const take = (re: RegExp) => {
    const found = rest.match(re);
    if (found) rest = rest.slice(found[0].length);
    return found;
  };
  let found: RegExpMatchArray | null;

  if (take(/^(?:min|m(?!aj))/)) third = { semitones: 3, degree: 3 };
  while (rest) {
    const size = rest.length;
    if ((found = take(/^(?:maj|M)(7|9|11|13)?/)) || (found = take(/^(7|9|11|13)(?:M|\+)(?!\d)/))) {
      // "9+" and "11+" raise that note; "7+" is the way to write 7M in Brazil
      const isRaised = found[0].endsWith('+') && found[1] !== '7';
      if (isRaised) add(Number(found[1]), EXTENSIONS[Number(found[1])] + 1);
      else if (found[1]) {
        seventh = { semitones: 11, degree: 7 };
        if (found[1] !== '7') add(Number(found[1]), EXTENSIONS[Number(found[1])]);
      }
    } else if ((found = take(/^(?:dim|°|º)(7)?/)) || (found = take(/^(7)(?:°|º)/))) {
      isDim = true;
      third = { semitones: 3, degree: 3 };
      fifth = { semitones: 6, degree: 5 };
      if (found[1]) seventh = { semitones: 9, degree: 7 };
    } else if (take(/^ø7?/)) {
      third = { semitones: 3, degree: 3 };
      fifth = { semitones: 6, degree: 5 };
      seventh = { semitones: 10, degree: 7 };
    } else if (take(/^(?:aug|#5|\+5|5\+|\+(?!\d))/)) {
      fifth = { semitones: 8, degree: 5 };
    } else if (take(/^(?:b5|-5)/)) {
      fifth = { semitones: 6, degree: 5 };
    } else if (take(/^(?:sus)?2(?!\d)/)) {
      third = { semitones: 2, degree: 2 };
    } else if (take(/^(?:sus4?|4(?![\d+]))/)) {
      third = { semitones: 5, degree: 4 };
    } else if ((found = take(/^add([#b]?)(2|4|9|11|13)(?!\d)/))) {
      const degree = { 2: 9, 4: 11 }[found[2]] ?? Number(found[2]);
      add(degree, EXTENSIONS[degree] + (found[1] === '#' ? 1 : found[1] === 'b' ? -1 : 0));
    } else if (take(/^(?:[#+]4|4\+)/)) {
      add(11, 18);
    } else if ((found = take(/^([#b+-])(9|11|13)/))) {
      const degree = Number(found[2]);
      add(degree, EXTENSIONS[degree] + (found[1] === '#' || found[1] === '+' ? 1 : -1));
    } else if (take(/^6/)) {
      add(6, 9);
    } else if (take(/^7/)) {
      seventh ??= { semitones: 10, degree: 7 };
    } else if (take(/^5/)) {
      // Already there
    } else if ((found = take(/^(\/?)(9|11|13)/))) {
      const degree = Number(found[2]);
      // C9 has a seventh, and C(9) is only C with its ninth
      if (!found[1] && !isDim) {
        seventh ??= { semitones: 10, degree: 7 };
        if (degree > 9 && !added.has(9)) add(9, 14, true);
        if (degree === 11 && third?.semitones === 4) third = { ...third, optional: true };
      }
      add(degree, EXTENSIONS[degree]);
    } else take(/^\//);
    if (rest.length === size) return null;
  }

  const isFull = Boolean(seventh) || added.size > 0;
  const tones = [
    { semitones: 0, degree: 1 },
    third,
    fifth && { ...fifth, optional: isFull && fifth.semitones === 7 },
    seventh,
    ...[...added.values()].sort((a, b) => a.semitones - b.semitones),
  ].filter((tone): tone is Tone => Boolean(tone));
  return { root, bass: bass && pitchClass(bass) !== pitchClass(root) ? bass : undefined, tones };
}

const LETTERS = 'CDEFGAB';

/** "F#" for the third of D, and not "Gb". */
function toneName(root: string, { semitones, degree }: Tone): string {
  const letter = LETTERS[(LETTERS.indexOf(root[0]) + degree - 1) % 7];
  const pitch = (pitchClass(root) + semitones) % 12;
  const shift = ((pitch - pitchClass(letter) + 18) % 12) - 6;
  if (Math.abs(shift) > 1) return transposeNote(root, semitones, root[1] === 'b');
  return letter + (shift === 1 ? '#' : shift === -1 ? 'b' : '');
}

export function chordNotes({ root, tones }: ChordInfo): string[] {
  return tones.map((tone) => toneName(root, tone));
}

export interface PianoKey {
  /** Semitones from the C that is furthest to the left. */
  key: number;
  name: string;
  isBass: boolean;
}

export function pianoKeys(chord: ChordInfo): PianoKey[] {
  const bass = chord.bass ? pitchClass(chord.bass) : undefined;
  let root = pitchClass(chord.root);
  if (bass !== undefined && root < bass) root += 12;
  const names = chordNotes(chord);
  const keys = chord.tones.map(({ semitones }, i) => ({
    key: root + semitones,
    name: names[i],
    isBass: false,
  }));
  return bass === undefined ? keys : [{ key: bass, name: chord.bass!, isBass: true }, ...keys];
}

/** One fret for each string, from the thickest to the thinnest: 0 is open and -1 is not played. */
export type GuitarShape = number[];

export const OPEN_STRINGS = [40, 45, 50, 55, 59, 64];

/** What everyone learns first, even where another position would take fewer fingers. */
const FIRST_POSITIONS: Record<string, string> = {
  C: 'x32010', D: 'xx0232', E: '022100', G: '320003', A: 'x02220',
  Am: 'x02210', Dm: 'xx0231', Em: '022000',
  A7: 'x02020', B7: 'x21202', C7: 'x32310', D7: 'xx0212', E7: '020100', G7: '320001',
  Am7: 'x02010', Dm7: 'xx0211', Em7: '020000',
  C7M: 'x32000', D7M: 'xx0222', E7M: '021100', F7M: 'xx3210', G7M: '320002', A7M: 'x02120',
  Dsus4: 'xx0233', Esus4: '022200', Gsus4: '330013', Asus4: 'x02230',
  Dsus2: 'xx0230', Asus2: 'x02200',
  Cadd9: 'x32030', Gadd9: '320203',
  C6: 'x32210', D6: 'xx0202', E6: '022120', G6: '320000', A6: 'x02222',
  C9: 'x3233x', D9: 'x5455x', B9: 'x2122x',
  Csus2: 'x30013', Fsus2: 'xx3013',
  'D/F#': '2x0232', 'G/B': 'x20003', 'C/E': '032010', 'C/G': '332010', 'A/C#': 'x42220',
  'E/G#': '422100', 'F/A': 'x03211', 'F/C': 'x33211', 'Am/G': '302210',
  'G/D': 'xx0003', 'G/A': 'x00003', 'D7/F#': '2x0212', 'C/D': 'xx0010',
};
/** Shapes with a barre, which move along the neck. */
const ON_SIXTH: Record<string, string> = {
  E: '022100', Em: '022000', E7: '020100', Em7: '020000', E7M: '021100', Esus4: '022200', E7sus4: '020200',
  E5: '022xxx',
};
const ON_FIFTH: Record<string, string> = {
  A: 'x02220', Am: 'x02210', A7: 'x02020', Am7: 'x02010', A7M: 'x02120', Asus4: 'x02230',
  Asus2: 'x02200', A7sus4: 'x02030', A5: 'x022xx',
};

const kindOf = ({ tones }: ChordInfo) =>
  [...new Set(tones.map((t) => t.semitones % 12))].sort((a, b) => a - b).join();
const fullKindOf = (chord: ChordInfo) =>
  `${pitchClass(chord.root)}:${kindOf(chord)}:${chord.bass ? pitchClass(chord.bass) : ''}`;

function readTable(table: Record<string, string>, keyOf: (chord: ChordInfo) => string) {
  return new Map(
    Object.entries(table).map(([name, frets]) => [
      keyOf(readChord(name)!),
      [...frets].map((c) => (c === 'x' ? -1 : Number(c))),
    ])
  );
}
const firstPositions = readTable(FIRST_POSITIONS, fullKindOf);
const onSixth = readTable(ON_SIXTH, kindOf);
const onFifth = readTable(ON_FIFTH, kindOf);

/** The strings that one finger presses together, or null when each note has its own finger. */
export function barreOf(shape: GuitarShape): { fret: number; from: number; to: number } | null {
  const fretted = shape.filter((f) => f > 0);
  if (fretted.length <= 4) return null;
  const fret = Math.min(...fretted);
  const from = shape.indexOf(fret);
  const to = shape.lastIndexOf(fret);
  return to > from && !shape.slice(from, to).includes(0) ? { fret, from, to } : null;
}

function fingersOf(shape: GuitarShape): number {
  const fretted = shape.filter((f) => f > 0);
  const barre = barreOf(shape);
  return barre ? 1 + fretted.filter((f) => f > barre.fret).length : fretted.length;
}

const WIDEST = 4; // Frets that a hand reaches
const LAST_FRET = 12;
/** Further up there is an easier position with open strings. */
const LAST_BARRE = 8;

/** Tries every position that the hand can reach and keeps the most comfortable one. */
function findShape(chord: ChordInfo): GuitarShape | null {
  const root = pitchClass(chord.root);
  const pitches = new Map(chord.tones.map((t) => [(root + t.semitones) % 12, Boolean(t.optional)]));
  const bass = chord.bass ? pitchClass(chord.bass) : root;
  pitches.set(bass, false);
  const needed = [...pitches].filter(([, optional]) => !optional).map(([pitch]) => pitch);

  let best: GuitarShape | null = null;
  let bestCost = Infinity;
  const consider = (shape: GuitarShape) => {
    const sounding = shape.flatMap((f, i) => (f < 0 ? [] : [OPEN_STRINGS[i] + f]));
    const heard = new Set(sounding.map((p) => p % 12));
    if (sounding.length < 3 || sounding[0] % 12 !== bass) return;
    if (Math.min(...sounding) !== sounding[0] || needed.some((p) => !heard.has(p))) return;
    const fingers = fingersOf(shape);
    if (fingers > 4) return;
    const fretted = shape.filter((f) => f > 0);
    const first = shape.findIndex((f) => f >= 0);
    const skipped = shape.slice(first).filter((f, i, rest) => f < 0 && rest.slice(i).some((g) => g >= 0)).length;
    const silent = shape.filter((f) => f < 0).length;
    const highest = Math.max(0, ...fretted);
    const reach = fretted.length ? highest - Math.min(...fretted) : 0;
    const missing = pitches.size - heard.size;
    const cost =
      fingers + highest * 0.7 + reach * 0.5 + silent * 1.7 + skipped * 1.5 + missing * 1.5 + (barreOf(shape) ? 1 : 0) +
      (sounding.length < 4 ? 4 : 0);
    if (cost < bestCost) {
      bestCost = cost;
      best = shape;
    }
  };

  for (let low = 1; low + WIDEST - 1 <= LAST_FRET; low++) {
    const choices = OPEN_STRINGS.map((open) => {
      const frets = [-1];
      for (const f of [0, ...Array.from({ length: WIDEST }, (_, i) => low + i)]) {
        if (pitches.has((open + f) % 12)) frets.push(f);
      }
      return frets;
    });
    const fill = (shape: GuitarShape) => {
      if (shape.length === OPEN_STRINGS.length) consider(shape);
      else for (const f of choices[shape.length]) fill([...shape, f]);
    };
    fill([]);
  }
  return best;
}

export function guitarShape(chord: ChordInfo): GuitarShape | null {
  const known = firstPositions.get(fullKindOf(chord));
  if (known) return known;
  if (!chord.bass) {
    const kind = kindOf(chord);
    const move = (shape: GuitarShape | undefined, by: number) =>
      shape && { by, shape: shape.map((f) => (f < 0 ? f : f + by)) };
    const root = pitchClass(chord.root);
    const moved = [
      move(onSixth.get(kind), (root - 4 + 12) % 12),
      move(onFifth.get(kind), (root - 9 + 12) % 12),
    ].filter((m) => m !== undefined);
    moved.sort((a, b) => a.by - b.by);
    if (moved.length && moved[0].by <= LAST_BARRE) return moved[0].shape;
  }
  return findShape(chord);
}
