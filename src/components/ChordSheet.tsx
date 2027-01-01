import { StickyNote, UserRound } from 'lucide-react';
import type { KeyboardEvent, MouseEvent } from 'react';
import { splitPair } from '../lib/chordPairs';
import { chordsIn, cleanChord, isChordToken, splitNoteChords, type ParsedLine, type SongNote } from '../lib/chords';

export function renderChordToken(token: string, keyPrefix: string) {
  if (!isChordToken(token)) return token;
  // The bass is a note: the "/9" of C6/9 is not one
  const slashIdx = token.search(/\/[A-G]/);
  if (slashIdx === -1) return token;

  const mainPart = token.slice(0, slashIdx);
  const bassPart = token.slice(slashIdx); // includes "/" and bass note, e.g. "/C#"
  return (
    <span key={keyPrefix}>
      {mainPart}
      <span className="chord-bass" title={`Nota de bajo: ${bassPart.slice(1)}`}>
        {bassPart}
      </span>
    </span>
  );
}

function renderChords(text: string, keyPrefix: string) {
  return text
    .split(/(\s+)/)
    // "C-G-Am" are three chords
    .flatMap((part) =>
      isChordToken(part) || !chordsIn(part).length ? part : part.split(/([-–—|,>]+)/)
    )
    .map((part, idx) =>
      isChordToken(part) ? (
        <span key={`${keyPrefix}-${idx}`} data-chord={cleanChord(part)}>
          {renderChordToken(part, `${keyPrefix}-${idx}`)}
        </span>
      ) : (
        part
      )
    );
}

/** How far from a chord a finger still means that chord, and not the lyric under it. */
const NEAR_X = 16;
const NEAR_Y = 7;

function chordNear(sheet: HTMLElement, x: number, y: number): string | undefined {
  let found: string | undefined;
  let nearest = Infinity;
  for (const el of sheet.querySelectorAll<HTMLElement>('[data-chord]')) {
    const box = el.getBoundingClientRect();
    const dx = Math.max(box.left - x, 0, x - box.right);
    const dy = Math.max(box.top - y, 0, y - box.bottom);
    if (dx > NEAR_X || dy > NEAR_Y || dx + dy >= nearest) continue;
    nearest = dx + dy;
    found = el.dataset.chord;
  }
  return found;
}

function NoteLine({ note, personal }: { note: SongNote; personal: boolean }) {
  const Icon = personal ? UserRound : StickyNote;
  return (
    <div
      className={`note-line ${personal ? 'personal' : ''}`}
      role="note"
      aria-label={`${personal ? 'Mi nota' : 'Nota'}: ${note.text}`}
    >
      <Icon size="1.1em" aria-hidden />
      <span>
        {(note.fixed ? [{ text: note.text, chord: false }] : splitNoteChords(note.text)).map(
          (part, idx) => (part.chord ? <strong key={idx}>{part.text}</strong> : part.text)
        )}
      </span>
    </div>
  );
}

/**
 * Keeps in one column a chord line with its lyric, a section title with its first lines, and a
 * note with what it is about.
 */
function groupLines(lines: ParsedLine[]): number[][] {
  const groups: number[][] = [];
  lines.forEach((line, idx) => {
    const previous = lines[idx - 1]?.type;
    const joins =
      previous === 'section' || previous === 'note' || (previous === 'chord' && line.type !== 'section' && line.type !== 'note');
    if (joins && groups.length > 0) groups[groups.length - 1].push(idx);
    else groups.push([idx]);
  });
  return groups;
}

interface ChordSheetProps {
  lines: ParsedLine[];
  fontSize?: number;
  twoColumns?: boolean;
  /** Sets how many columns there are, on any screen, with the lines closer together. */
  columns?: number;
  /** Makes every line a button, to choose where a note goes or which one to change. */
  onPickLine?: (line: ParsedLine) => void;
  /** Tells which chord was tapped. The same can be done from a button, for who uses a keyboard. */
  onPickChord?: (chord: string) => void;
  /** The line being sung, when the sheet follows the voice. */
  currentLine?: number | null;
}

export function ChordSheet({ lines, fontSize = 15, twoColumns = false, columns, onPickLine, onPickChord, currentLine }: ChordSheetProps) {
  const pickProps = (idx: number) => {
    const line = lines[idx];
    if (!onPickLine || line.type === 'blank' || line.source < 0) return {};
    // A note over a lyric goes above its chords, so that it doesn't separate them
    const target = line.type === 'lyric' && lines[idx - 1]?.type === 'chord' ? lines[idx - 1] : line;
    const pick = () => onPickLine(target);
    return {
      role: 'button',
      tabIndex: 0,
      onClick: pick,
      onKeyDown: (e: KeyboardEvent) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        pick();
      },
    };
  };
  const pickChord = (e: MouseEvent<HTMLElement>) => {
    const chord = chordNear(e.currentTarget, e.clientX, e.clientY);
    if (chord) onPickChord?.(chord);
  };
  return (
    <pre
      onClick={onPickChord && !onPickLine ? pickChord : undefined}
      className={`chord-sheet ${columns ? 'fitted' : twoColumns ? 'two-col' : ''} ${onPickLine ? 'picking' : ''}`}
      style={{ fontSize, columnCount: columns }}
    >
      {groupLines(lines).map((group) => (
        <div key={group[0]} style={{ breakInside: 'avoid' }}>
          {group.map((idx) => {
            const line = lines[idx];
            if (line.note) {
              return (
                <div key={idx} {...pickProps(idx)}>
                  <NoteLine note={line.note} personal={Boolean(line.personal)} />
                </div>
              );
            }
            if (line.type === 'lyric' && lines[idx - 1]?.type === 'chord') {
              return (
                <div
                  key={idx}
                  className={`lyric-line ${idx === currentLine ? 'sung' : ''}`}
                  data-line={idx}
                  {...pickProps(idx)}
                >
                  {splitPair(lines[idx - 1].text, line.text).map((piece, pIdx) => (
                    <span key={pIdx} className="chord-pair">
                      {/* A row without chords doesn't leave an empty one above it */}
                      {piece.chords.trim() && (
                        <span className="chord-line">
                          {renderChords(piece.chords, `${idx}-${pIdx}`)}
                        </span>
                      )}
                      <span>{piece.lyric}</span>
                    </span>
                  ))}
                </div>
              );
            }
            if (line.type === 'chord') {
              // Drawn with its lyric
              if (lines[idx + 1]?.type === 'lyric') return null;
              return (
                <div key={idx} className="chord-line" data-chords={idx} {...pickProps(idx)}>
                  {renderChords(line.text, String(idx))}
                </div>
              );
            }
            return (
              <div
                key={idx}
                className={`${line.type === 'section' ? 'section-line' : 'lyric-line'} ${idx === currentLine ? 'sung' : ''}`}
                data-line={idx}
                {...pickProps(idx)}
              >
                {line.text || ' '}
              </div>
            );
          })}
        </div>
      ))}
    </pre>
  );
}
