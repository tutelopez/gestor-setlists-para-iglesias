import type { PersonalNote } from '../types';
import {
  getSemitoneDiff,
  prefersFlats,
  transposeNoteText,
  type ParsedLine,
  type SongNote,
} from './chords.ts';

/** Line of the notes that go after the whole song. */
export const END_OF_SONG = 100000;

/**
 * Personal notes are saved apart from the song, so each one remembers the line it is above. The
 * leader can change the lyrics or the key later: the words of that line find it again. Chords
 * change with the key, so a chord line is known by the words that follow it.
 */
export function anchorOf(lines: ParsedLine[], source: number): string {
  return (
    lines
      .find((line) => line.source >= source && (line.type === 'lyric' || line.type === 'section'))
      ?.text.trim() || ''
  );
}

function findLine(lines: ParsedLine[], note: PersonalNote): number {
  if (note.line >= END_OF_SONG) return note.line;
  const isAt = (line: ParsedLine) => anchorOf(lines, line.source) === note.anchor;
  const candidates = lines.filter(
    (line, idx) =>
      line.type !== 'blank' &&
      line.type !== 'note' &&
      !(line.type === 'lyric' && lines[idx - 1]?.type === 'chord') &&
      isAt(line)
  );
  const saved = lines.find((line) => line.source === note.line);
  if (saved && isAt(saved)) return note.line;
  let best = note.line;
  let distance = Infinity;
  for (const { source } of candidates) {
    if (Math.abs(source - note.line) < distance) {
      best = source;
      distance = Math.abs(source - note.line);
    }
  }
  return best;
}

/** The note as it is read in another key. */
export function noteInKey(note: PersonalNote, key: string): SongNote {
  return {
    fixed: note.fixed,
    text: note.fixed
      ? note.text
      : transposeNoteText(note.text, getSemitoneDiff(note.key, key), prefersFlats(key)),
  };
}

/** Adds a person's notes to the lyrics on their screen; the song is not changed. */
export function withPersonalNotes(
  lines: ParsedLine[],
  notes: PersonalNote[],
  key: string
): ParsedLine[] {
  if (!notes.length) return lines;
  const out = [...lines];
  for (const personal of notes) {
    const source = findLine(lines, personal);
    const note = noteInKey(personal, key);
    const at = out.findIndex((line) => line.source >= source && !line.personal);
    out.splice(at === -1 ? out.length : at, 0, {
      type: 'note',
      text: note.text,
      source,
      note,
      personal,
    });
  }
  return out;
}
