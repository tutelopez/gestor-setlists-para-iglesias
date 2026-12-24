import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { extractLink } from '../lib/audio';
import { Sheet } from './Sheet';
import { BusyButton } from './Busy';

/** Form to set the version of a song that the team listens to and learns. */
export function SongAudioSheet({
  link,
  onSave,
  onClose,
}: {
  link: string;
  onSave: (link: string) => Promise<void>;
  onClose: () => void;
}) {
  const [text, setText] = useState(link);
  const [saving, setSaving] = useState(false);
  const found = extractLink(text);

  const save = async (next: string) => {
    setSaving(true);
    try {
      await onSave(next);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet title="Audio de referencia" onClose={onClose} isForm>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (found) void save(found);
        }}
      >
        <div className="field">
          <label htmlFor="audio-link">Link de la versión que van a tocar</label>
          <input
            id="audio-link"
            type="text"
            inputMode="url"
            data-autofocus
            autoComplete="off"
            maxLength={2000}
            placeholder="Pega un link de YouTube, Spotify u otro"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          {text.trim() && !found && (
            <p className="muted" role="status" style={{ margin: 0, fontSize: '0.9rem' }}>
              Eso no parece un link.
            </p>
          )}
        </div>
        <BusyButton
          type="submit"
          className="btn btn-primary btn-block"
          disabled={!found}
          busy={saving}
          busyLabel="Guardando..."
        >
          Guardar
        </BusyButton>
        {link && (
          <button
            type="button"
            className="btn btn-tinted btn-block"
            style={{ color: 'var(--danger)' }}
            disabled={saving}
            onClick={() => void save('')}
          >
            <Trash2 size={18} /> Quitar audio
          </button>
        )}
      </form>
    </Sheet>
  );
}
