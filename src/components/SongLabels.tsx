import { Plus, X } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { BusyButton } from './Busy';
import {
  joinTags,
  MAX_TAGS,
  MAX_VOCALISTS,
  normalizeText,
  splitPeople,
  uniqueNames,
  VOICE_ROLES,
} from '../lib/vocals';
import { MUSICAL_KEYS, type Song, type SongVocalist } from '../types';
import { Sheet } from './Sheet';

const byName = (a: string, b: string) => a.localeCompare(b, 'es');

/** Every singer and theme registered in the repertoire, in alphabetical order. */
export function useLabelOptions() {
  const { songs } = useApp();
  return useMemo(
    () => ({
      voiceOptions: uniqueNames(songs.flatMap((s) => (s.vocalists || []).map((v) => v.name))).sort(
        byName
      ),
      tagOptions: uniqueNames(songs.flatMap((s) => s.tags || [])).sort(byName),
    }),
    [songs]
  );
}

/** Who sings a song, in which key, and its themes. */
export function SongLabelFields({
  songKey,
  vocalists,
  onChangeVocalists,
  tags,
  onChangeTags,
  tagInput,
  onChangeTagInput,
}: {
  songKey: string;
  vocalists: SongVocalist[];
  onChangeVocalists: (vocalists: SongVocalist[]) => void;
  tags: string[];
  onChangeTags: (tags: string[]) => void;
  /** Text not added yet; whoever saves includes it with joinTags. */
  tagInput: string;
  onChangeTagInput: (text: string) => void;
}) {
  const { users, services, activeGroupId } = useApp();
  const { voiceOptions, tagOptions } = useLabelOptions();
  const id = useId();

  // Suggested when typing a singer: known singers, members registered as voices, past crews
  const singerSuggestions = useMemo(
    () =>
      uniqueNames([
        ...voiceOptions,
        ...users
          .filter(
            (u) =>
              u.status === 'approved' &&
              normalizeText(u.instrument || '').includes('voz') &&
              (u.groupIds.length === 0 || u.groupIds.includes(activeGroupId))
          )
          .map((u) => u.displayName),
        ...services
          .filter((s) => s.groupId === activeGroupId)
          .flatMap((s) => VOICE_ROLES.flatMap((role) => splitPeople(s.crew?.[role] || ''))),
      ]).sort(byName),
    [voiceOptions, users, services, activeGroupId]
  );
  const unusedTags = tagOptions.filter(
    (option) => !tags.some((tag) => normalizeText(tag) === normalizeText(option))
  );

  const addTags = (text: string) => {
    onChangeTags(joinTags(tags, text));
    onChangeTagInput('');
  };

  return (
    <>
      <div className="field" role="group" aria-labelledby={`${id}-voices`}>
        <div className="row-between">
          <strong id={`${id}-voices`} style={{ fontSize: '0.9rem' }}>
            Voz principal y tono de cada cantante
          </strong>
          <button
            type="button"
            className="btn btn-sm btn-soft"
            disabled={vocalists.length >= MAX_VOCALISTS}
            onClick={() => onChangeVocalists([...vocalists, { name: '', key: songKey }])}
          >
            <Plus size={13} /> Cantante
          </button>
        </div>
        {vocalists.length === 0 ? (
          <p className="muted" style={{ margin: 0, fontSize: '0.9rem' }}>
            Agrega quién la canta y en qué tono. Ej. Fede en D, Juli en C.
          </p>
        ) : (
          <>
            {vocalists.map((v, idx) => (
              <div key={idx} className="row-wrap" style={{ flexWrap: 'nowrap' }}>
                <input
                  type="text"
                  list={`${id}-singers`}
                  aria-label={`Cantante ${idx + 1}`}
                  placeholder="Nombre"
                  maxLength={100}
                  value={v.name}
                  onChange={(e) =>
                    onChangeVocalists(
                      vocalists.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x))
                    )
                  }
                  style={{ flex: 1, minWidth: 0 }}
                />
                <select
                  aria-label={`Tono de ${v.name || `cantante ${idx + 1}`}`}
                  value={v.key}
                  onChange={(e) =>
                    onChangeVocalists(
                      vocalists.map((x, i) => (i === idx ? { ...x, key: e.target.value } : x))
                    )
                  }
                  style={{ width: 84 }}
                >
                  {MUSICAL_KEYS.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn-sm btn-icon btn-danger"
                  aria-label={`Quitar ${v.name || `cantante ${idx + 1}`}`}
                  onClick={() => onChangeVocalists(vocalists.filter((_, i) => i !== idx))}
                >
                  <X size={14} />
                </button>
              </div>
            ))}
            <p className="muted" style={{ margin: 0, fontSize: '0.9rem' }}>
              La primera es la voz habitual. En cada servicio puedes elegir otra.
            </p>
          </>
        )}
        <datalist id={`${id}-singers`}>
          {singerSuggestions.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      </div>

      <div className="field">
        <label htmlFor={`${id}-tags`}>Etiquetas por temática</label>
        {tags.length > 0 && (
          <div className="row-wrap" style={{ gap: 6 }}>
            {tags.map((tag) => (
              <button
                key={tag}
                type="button"
                className="btn btn-sm btn-soft"
                aria-label={`Quitar etiqueta ${tag}`}
                onClick={() => onChangeTags(tags.filter((t) => t !== tag))}
              >
                {tag} <X size={12} />
              </button>
            ))}
          </div>
        )}
        <div className="row-wrap" style={{ flexWrap: 'nowrap' }}>
          <input
            id={`${id}-tags`}
            type="text"
            maxLength={60}
            placeholder="Ej. Agradecimiento, Obrar de Dios"
            value={tagInput}
            onChange={(e) => onChangeTagInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addTags(tagInput);
              }
            }}
            style={{ flex: 1, minWidth: 0 }}
          />
          <button
            type="button"
            className="btn btn-soft"
            disabled={!tagInput.trim()}
            onClick={() => addTags(tagInput)}
          >
            <Plus size={14} /> Agregar
          </button>
        </div>
        {unusedTags.length > 0 && tags.length < MAX_TAGS && (
          <div
            className="row-wrap"
            role="group"
            aria-label="Temáticas ya usadas"
            style={{ gap: 6 }}
          >
            {unusedTags.map((tag) => (
              <button
                key={tag}
                type="button"
                className="btn btn-sm btn-tinted"
                aria-label={`Agregar etiqueta ${tag}`}
                onClick={() => onChangeTags(joinTags(tags, tag))}
              >
                <Plus size={12} /> {tag}
              </button>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

/** Form to set only the singers and themes of a song, without its whole editor. */
export function SongLabelsSheet({ song, onClose }: { song: Song; onClose: () => void }) {
  const { saveSong, showToast } = useApp();
  const [vocalists, setVocalists] = useState<SongVocalist[]>(
    song.vocalists?.length ? song.vocalists : [{ name: '', key: song.originalKey }]
  );
  const [tags, setTags] = useState(song.tags || []);
  const [tagInput, setTagInput] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      await saveSong({ ...song, vocalists, tags: joinTags(tags, tagInput) });
      onClose();
    } catch {
      showToast('No se pudo guardar. Intenta de nuevo.', 'err');
      setSaving(false);
    }
  };

  return (
    <Sheet title="Voz y temáticas" onClose={onClose} isForm>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <SongLabelFields
          songKey={song.originalKey}
          vocalists={vocalists}
          onChangeVocalists={setVocalists}
          tags={tags}
          onChangeTags={setTags}
          tagInput={tagInput}
          onChangeTagInput={setTagInput}
        />
        <BusyButton
          type="submit"
          className="btn btn-primary btn-block"
          busy={saving}
          busyLabel="Guardando..."
        >
          Guardar
        </BusyButton>
      </form>
    </Sheet>
  );
}
