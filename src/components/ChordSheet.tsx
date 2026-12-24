import { StickyNote, UserRound } from 'lucide-react';
import type { KeyboardEvent } from 'react';
import { isChordToken, splitNoteChords, type ParsedLine, type SongNote } from '../lib/chords';

export function renderChordToken(token: string, keyPrefix: string) {
  if (!isChordToken(token)) return token;
  const slashIdx = token.indexOf('/');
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
  /** Makes every line a button, to choose where a note goes or which one to change. */
  onPickLine?: (line: ParsedLine) => void;
  /** The line being sung, when the sheet follows the voice. */
  currentLine?: number | null;
}

export function ChordSheet({ lines, fontSize = 15, twoColumns = false, onPickLine, currentLine }: ChordSheetProps) {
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
  return (
    <pre className={`chord-sheet ${twoColumns ? 'two-col' : ''} ${onPickLine ? 'picking' : ''}`} style={{ fontSize }}>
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
            if (line.type === 'chord') {
              const parts = line.text.split(/(\s+)/);
              return (
                <div key={idx} className="chord-line" {...pickProps(idx)}>
                  {parts.map((part, pIdx) =>
                    part.trim() ? renderChordToken(part, `${idx}-${pIdx}`) : part
                  )}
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
