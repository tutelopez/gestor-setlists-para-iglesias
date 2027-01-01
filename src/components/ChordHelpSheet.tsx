import { useEffect, useRef, useState } from 'react';
import { prefersFlats, transposeChord } from '../lib/chords';
import { chordNotes, guitarShape, readChord } from '../lib/chordShapes';
import { GuitarDiagram, PianoDiagram } from './ChordDiagrams';
import { renderChordToken } from './ChordSheet';
import { Sheet } from './Sheet';

interface ChordHelpSheetProps {
  /** The chord that was tapped, as it is on screen. */
  chord: string;
  /** All the chords of the song, as they are on screen. */
  chords: string[];
  capo: number;
  /** The key in which the song sounds. */
  concertKey: string;
  onClose: () => void;
}

/** How to play a chord. With a capo the guitar plays the one on screen, and the piano what sounds. */
export function ChordHelpSheet({ chord, chords, capo, concertKey, onClose }: ChordHelpSheetProps) {
  const [name, setName] = useState(chord);
  const chosenRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    chosenRef.current?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, []);

  const sounding = capo ? transposeChord(name, capo, prefersFlats(concertKey)) : name;
  const onGuitar = readChord(name);
  const onPiano = readChord(sounding);
  const shape = onGuitar && guitarShape(onGuitar);

  return (
    <Sheet title="Cómo se toca" onClose={onClose}>
      <div className="chord-choices" role="group" aria-label="Acordes de la canción">
        {chords.map((c) => (
          <button
            key={c}
            ref={c === name ? chosenRef : undefined}
            type="button"
            className={`chip ${c === name ? 'current' : ''}`}
            aria-pressed={c === name}
            onClick={() => setName(c)}
          >
            {c}
          </button>
        ))}
      </div>
      {onGuitar && onPiano ? (
        <div className="chord-help" aria-live="polite">
          <section>
            <h3>
              Guitarra: <span className="chord-name">{renderChordToken(name, 'guitar')}</span>
            </h3>
            {capo > 0 && <p className="muted">Con el capo en el traste {capo}</p>}
            {shape ? (
              <GuitarDiagram shape={shape} label={name} />
            ) : (
              <p className="muted">No hay una posición cómoda para este acorde.</p>
            )}
          </section>
          <section>
            <h3>
              Piano: <span className="chord-name">{renderChordToken(sounding, 'piano')}</span>
            </h3>
            {capo > 0 && <p className="muted">Así suena, sin capo</p>}
            <PianoDiagram chord={onPiano} label={sounding} />
            <p>
              Notas: {chordNotes(onPiano).join(', ')}
              {onPiano.bass && <>. En el bajo, {onPiano.bass}</>}
            </p>
          </section>
        </div>
      ) : (
        <p className="muted">No se reconoce este acorde. Revisa cómo está escrito en la canción.</p>
      )}
    </Sheet>
  );
}
