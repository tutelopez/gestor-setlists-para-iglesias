import { StickyNote, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { isChordLine, splitNoteChords, type SongNote } from '../lib/chords';
import { Sheet } from './Sheet';
import { BusyButton } from './Busy';

const NOTE_MAX_LENGTH = 200;

/** Form to write a note of the lyrics, or to change or remove one. */
export function NoteSheet({
  initial,
  personal = false,
  onSave,
  onDelete,
  onClose,
}: {
  initial?: SongNote;
  /** For the person who writes it, instead of the whole team. */
  personal?: boolean;
  onSave: (note: SongNote) => Promise<void>;
  onDelete?: () => Promise<void>;
  onClose: () => void;
}) {
  const [text, setText] = useState(initial?.text || '');
  const [fixed, setFixed] = useState(initial?.fixed ?? false);
  const [saving, setSaving] = useState(false);
  const chords = splitNoteChords(text).filter((part) => part.chord);

  const run = async (action: () => Promise<void>) => {
    setSaving(true);
    try {
      await action();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet title={personal ? 'Mi nota' : initial ? 'Editar nota' : 'Nueva nota'} onClose={onClose} isForm>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) void run(() => onSave({ text, fixed }));
        }}
      >
        <div className="field">
          <label htmlFor="note-text">{personal ? 'Solo la ves tú' : 'Nota para el equipo'}</label>
          <input
            id="note-text"
            type="text"
            data-autofocus
            required
            maxLength={NOTE_MAX_LENGTH}
            placeholder={
              personal ? 'Ej. Aquí entro suave' : 'Ej. Hacer arreglo A-B-C antes del coro'
            }
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
        {chords.length > 0 && (
          <label className="row-wrap" style={{ cursor: 'pointer', flexWrap: 'nowrap' }}>
            <input
              type="checkbox"
              checked={!fixed}
              onChange={(e) => setFixed(!e.target.checked)}
              style={{ width: 22, height: 22, minHeight: 22, flexShrink: 0 }}
            />
            <span>
              {chords.map((part) => part.text).join(', ')}: son acordes y cambian con el tono
            </span>
          </label>
        )}
        <BusyButton
          type="submit"
          className="btn btn-primary btn-block"
          disabled={!text.trim()}
          busy={saving}
          busyLabel="Guardando..."
        >
          Guardar nota
        </BusyButton>
        {onDelete && (
          <button
            type="button"
            className="btn btn-tinted btn-block"
            style={{ color: 'var(--danger)' }}
            disabled={saving}
            onClick={() => void run(onDelete)}
          >
            <Trash2 size={18} /> Borrar nota
          </button>
        )}
      </form>
    </Sheet>
  );
}

const NEW_NOTE = 'Escribe aquí la nota';

/** Adds a note above the line where the cursor is, in a text box with lyrics. */
export function InsertNoteButton({
  textareaId,
  onChange,
}: {
  textareaId: string;
  onChange: (text: string) => void;
}) {
  const insert = () => {
    const box = document.getElementById(textareaId) as HTMLTextAreaElement | null;
    if (!box) return;
    const { value } = box;
    const startOfLine = (position: number) =>
      position <= 0 ? 0 : value.lastIndexOf('\n', position - 1) + 1;
    let lineStart = startOfLine(box.selectionStart);
    // Above the chords of a lyric, so that the note doesn't separate them
    const previousStart = startOfLine(lineStart - 1);
    const line = value.slice(lineStart).split('\n')[0];
    if (line.trim() && !isChordLine(line) && isChordLine(value.slice(previousStart, lineStart))) {
      lineStart = previousStart;
    }
    const opening = '{nota: ';
    onChange(`${value.slice(0, lineStart)}${opening}${NEW_NOTE}}\n${value.slice(lineStart)}`);
    // Once the new text is in the box, leave the example selected to write over it
    window.setTimeout(() => {
      const from = lineStart + opening.length;
      box.focus();
      box.setSelectionRange(from, from + NEW_NOTE.length);
    });
  };

  return (
    <button type="button" className="btn btn-sm btn-soft" onClick={insert}>
      <StickyNote size={14} /> Insertar nota
    </button>
  );
}
