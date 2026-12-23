import type { ServiceSongItem } from '../types';
import type { ParsedLine } from './chords';

/** One part of a song, such as "Coro", with its title line and everything up to the next one. */
export interface SongPart {
  /** What a service saves: the title of the part, numbered when two different ones share it. */
  id: string;
  lines: ParsedLine[];
}

export interface SongParts {
  parts: SongPart[];
  /** The parts in the order the song is written, with the repeated ones. */
  written: string[];
}

/** Name of what comes before the first title. */
const OPENING = 'Inicio';

export const MAX_ORDER_LENGTH = 60;

const partTitle = (text: string) =>
  text.trim().replace(/^\[|\]:?$/g, '').replace(/:$/, '').trim();

const isBlank = (line: ParsedLine) => line.type === 'blank';

/** Personal notes are left out: they must not change what the leader's order refers to. */
const sharedLines = (lines: ParsedLine[]) => lines.filter((line) => !line.personal);

const contentOf = (lines: ParsedLine[]) =>
  sharedLines(lines)
    .filter((line) => line.type !== 'section' && !isBlank(line))
    .map((line) => line.text.trim())
    .join('\n');

function trimBlanks(lines: ParsedLine[]): ParsedLine[] {
  const first = lines.findIndex((line) => !isBlank(line));
  if (first === -1) return [];
  let end = lines.length;
  while (isBlank(lines[end - 1])) end--;
  return lines.slice(first, end);
}

/** Puts the personal notes of a repeated part in the same place of the one that is kept. */
function withPersonalNotesOf(kept: ParsedLine[], repeated: ParsedLine[]): ParsedLine[] {
  const out = [...kept];
  let position = 0;
  for (const line of repeated) {
    if (!line.personal) {
      position++;
      continue;
    }
    let at = 0;
    for (let seen = 0; at < out.length && (seen < position || out[at].personal); at++) {
      if (!out[at].personal) seen++;
    }
    out.splice(at, 0, line);
  }
  return out;
}

/** Splits a song at its titles: [Verso 1], Coro:, Puente... */
export function splitSongParts(lines: ParsedLine[]): SongParts {
  const blocks: { title: string; lines: ParsedLine[] }[] = [{ title: OPENING, lines: [] }];
  for (const line of lines) {
    if (line.type === 'section') {
      // A note right above a title is about the part that starts there
      const before = blocks[blocks.length - 1].lines;
      let from = before.length;
      while (from > 0 && before[from - 1].type === 'note') from--;
      blocks.push({ title: partTitle(line.text) || 'Parte', lines: before.splice(from) });
    }
    blocks[blocks.length - 1].lines.push(line);
  }

  const parts: SongPart[] = [];
  const written: string[] = [];
  const byTitle = new Map<string, SongPart[]>();
  blocks.forEach((block, index) => {
    const own = trimBlanks(block.lines);
    if (index === 0 && own.length === 0) return;
    const key = block.title.toLowerCase();
    const sameTitle = byTitle.get(key) || [];
    const content = contentOf(own);
    // "[Coro]" with nothing below, or with the same as before, is the same part again
    const repeated = sameTitle.find((part) => !content || contentOf(part.lines) === content);
    if (repeated) {
      repeated.lines = withPersonalNotesOf(repeated.lines, own);
      written.push(repeated.id);
      return;
    }
    const part: SongPart = {
      id: sameTitle.length ? `${sameTitle[0].id} (${sameTitle.length + 1})` : block.title,
      lines: own,
    };
    byTitle.set(key, [...sameTitle, part]);
    parts.push(part);
    written.push(part.id);
  });
  return { parts, written };
}

/** ["Coro", "Coro", "Puente"] is Coro twice and then Puente. */
export function groupOrder(order: string[]): { id: string; times: number }[] {
  const groups: { id: string; times: number }[] = [];
  for (const id of order) {
    const last = groups[groups.length - 1];
    if (last?.id === id) last.times++;
    else groups.push({ id, times: 1 });
  }
  return groups;
}

/** Firestore rejects undefined, so an entry without an order doesn't have the field. */
export function withOrder(item: ServiceSongItem, order?: string[]): ServiceSongItem {
  const { order: _previous, ...rest } = item;
  return order?.length ? { ...rest, order } : rest;
}

export function describeOrder(order: string[]): string {
  return groupOrder(order)
    .map(({ id, times }) => (times > 1 ? `${id} x${times}` : id))
    .join(', ');
}

/** The song as it is played in one service. The song itself is not changed. */
export function applySongOrder(lines: ParsedLine[], order?: string[]): ParsedLine[] {
  if (!order?.length) return lines;
  const parts = new Map(splitSongParts(lines).parts.map((part) => [part.id, part]));
  const title = (text: string): ParsedLine => ({ type: 'section', text, source: -1 });
  return groupOrder(order).flatMap(({ id, times }, index) => {
    const suffix = times > 1 ? ` x${times}` : '';
    const own = parts.get(id)?.lines;
    let played: ParsedLine[];
    if (!own) {
      played = [
        title(`[${id}]${suffix}`),
        { type: 'lyric', text: '(Esta parte ya no está en la canción)', source: -1 },
      ];
    } else if (own.some((line) => line.type === 'section')) {
      played = own.map((line) =>
        line.type === 'section' ? { ...line, text: `${line.text.trimEnd()}${suffix}` } : line
      );
    } else {
      played = suffix ? [title(`[${id}]${suffix}`), ...own] : own;
    }
    return index > 0 ? [{ type: 'blank', text: '', source: -1 } as ParsedLine, ...played] : played;
  });
}
