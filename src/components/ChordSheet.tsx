import React from 'react';
import { isChordToken, type ParsedLine } from '../lib/chords';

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

/** Keeps a chord line with its lyric, and a section title with its first lines, in one column. */
function groupLines(lines: ParsedLine[]): number[][] {
  const groups: number[][] = [];
  lines.forEach((line, idx) => {
    const previous = lines[idx - 1]?.type;
    const joins = previous === 'section' || (previous === 'chord' && line.type !== 'section');
    if (joins && groups.length > 0) groups[groups.length - 1].push(idx);
    else groups.push([idx]);
  });
  return groups;
}

interface ChordSheetProps {
  lines: ParsedLine[];
  fontSize?: number;
  twoColumns?: boolean;
}

export function ChordSheet({ lines, fontSize = 15, twoColumns = false }: ChordSheetProps) {
  return (
    <pre className={`chord-sheet ${twoColumns ? 'two-col' : ''}`} style={{ fontSize }}>
      {groupLines(lines).map((group) => (
        <div key={group[0]} style={{ breakInside: 'avoid' }}>
          {group.map((idx) => {
            const line = lines[idx];
            if (line.type === 'chord') {
              const parts = line.text.split(/(\s+)/);
              return (
                <div key={idx} className="chord-line">
                  {parts.map((part, pIdx) =>
                    part.trim() ? renderChordToken(part, `${idx}-${pIdx}`) : part
                  )}
                </div>
              );
            }
            return (
              <div key={idx} className={line.type === 'section' ? 'section-line' : 'lyric-line'}>
                {line.text || ' '}
              </div>
            );
          })}
        </div>
      ))}
    </pre>
  );
}
