export interface PairPiece {
  chords: string;
  lyric: string;
}

/**
 * Cuts a chord line and its lyric at the same places, always between words and between chords, so
 * that on a narrow screen both wrap together and each chord stays over its syllable.
 */
export function splitPair(chords: string, lyric: string): PairPiece[] {
  const free = (text: string, i: number) => i >= text.length || /\s/.test(text[i - 1]);
  const starts = (text: string, i: number) => i < text.length && !/\s/.test(text[i]);
  const pieces: PairPiece[] = [];
  let from = 0;
  for (let i = 1; i < Math.max(chords.length, lyric.length); i++) {
    if (!free(chords, i) || !free(lyric, i) || !(starts(chords, i) || starts(lyric, i))) continue;
    // Spaces at the start belong to the first word
    if (!chords.slice(from, i).trim() && !lyric.slice(from, i).trim()) continue;
    pieces.push({ chords: chords.slice(from, i), lyric: lyric.slice(from, i) });
    from = i;
  }
  pieces.push({ chords: chords.slice(from), lyric: lyric.slice(from) });
  return pieces;
}
