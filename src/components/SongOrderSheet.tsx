import { ArrowDown, ArrowUp, CopyPlus, Plus, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { parseAndTransposeLyrics } from '../lib/chords';
import { MAX_ORDER_LENGTH, splitSongParts } from '../lib/songOrder';
import type { Song } from '../types';
import { Sheet } from './Sheet';
import { BusyButton } from './Busy';

interface SongOrderSheetProps {
  song: Song;
  order?: string[];
  saveLabel: string;
  /** Without an order, the song is played as it is written. */
  onSave: (order?: string[]) => unknown;
  onClose: () => void;
}

/** For the leader: which parts of a song are played in one service, and in which order. */
export function SongOrderSheet({ song, order, saveLabel, onSave, onClose }: SongOrderSheetProps) {
  const { parts, written } = useMemo(
    () => splitSongParts(parseAndTransposeLyrics(song.lyricsChords, 0)),
    [song.lyricsChords]
  );
  const [steps, setSteps] = useState<string[]>(order?.length ? order : written);
  const full = steps.length >= MAX_ORDER_LENGTH;
  const isWritten = steps.join('\n') === written.join('\n');

  const swap = (a: number, b: number) => {
    const next = [...steps];
    [next[a], next[b]] = [next[b], next[a]];
    setSteps(next);
  };

  if (parts.length < 2) {
    return (
      <Sheet title="Orden de las partes" onClose={onClose}>
        <p style={{ margin: 0 }}>
          &quot;{song.title}&quot; no tiene sus partes marcadas. Edita la canción y escribe un título
          arriba de cada una, por ejemplo [Verso 1], [Coro] o [Puente].
        </p>
        {order && (
          <BusyButton className="btn btn-tinted btn-block" onClick={() => onSave()}>
            Quitar el orden guardado
          </BusyButton>
        )}
      </Sheet>
    );
  }

  return (
    <Sheet title="Orden de las partes" onClose={onClose} isForm>
      <div className="stack">
        <p className="muted" style={{ margin: 0 }}>
          {song.title}, solo para este servicio. La canción original no cambia.
        </p>
        <ol className="list-group order-steps">
          {steps.map((id, idx) => (
            <li key={idx} className="list-row">
              <span className="list-row-main list-row-title">
                {id}
              </span>
              <span className="list-row-end">
                <button
                  type="button"
                  className="btn btn-sm btn-icon btn-tinted"
                  aria-label={`Repetir ${id}`}
                  disabled={full}
                  onClick={() => setSteps([...steps.slice(0, idx + 1), ...steps.slice(idx)])}
                >
                  <CopyPlus size={16} />
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-icon btn-tinted"
                  aria-label={`Subir ${id}`}
                  disabled={idx === 0}
                  onClick={() => swap(idx - 1, idx)}
                >
                  <ArrowUp size={16} />
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-icon btn-tinted"
                  aria-label={`Bajar ${id}`}
                  disabled={idx === steps.length - 1}
                  onClick={() => swap(idx, idx + 1)}
                >
                  <ArrowDown size={16} />
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-icon btn-danger"
                  aria-label={`Quitar ${id}`}
                  onClick={() => setSteps(steps.filter((_, i) => i !== idx))}
                >
                  <X size={16} />
                </button>
              </span>
            </li>
          ))}
        </ol>
        <div className="stack-sm">
          <strong>Agregar al final</strong>
          <div className="row-wrap">
            {parts.map(({ id }) => (
              <button
                key={id}
                type="button"
                className="btn btn-sm btn-soft"
                disabled={full}
                onClick={() => setSteps([...steps, id])}
              >
                <Plus size={16} /> {id}
              </button>
            ))}
          </div>
        </div>
        <BusyButton
          className="btn btn-primary btn-block"
          disabled={steps.length === 0}
          busyLabel="Guardando..."
          onClick={() => onSave(isWritten ? undefined : steps)}
        >
          {saveLabel}
        </BusyButton>
        {!isWritten && (
          <button
            type="button"
            className="btn btn-tinted btn-block"
            onClick={() => setSteps(written)}
          >
            Volver a como está escrita
          </button>
        )}
      </div>
    </Sheet>
  );
}
