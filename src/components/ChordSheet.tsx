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

interface ChordSheetProps {
  lines: ParsedLine[];
  fontSize?: number;
  twoColumns?: boolean;
}

export function ChordSheet({ lines, fontSize = 15, twoColumns = false }: ChordSheetProps) {
  return (
    <pre className={`chord-sheet ${twoColumns ? 'two-col' : ''}`} style={{ fontSize }}>
      {lines.map((line, idx) => {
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
          <div
            key={idx}
            className={line.type === 'section' ? 'section-line' : 'lyric-line'}
          >
            {line.text || ' '}
          </div>
        );
      })}
    </pre>
  );
}
