import { useMemo, useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, ListOrdered, MessageCircle, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BusyButton, useBusy } from './Busy';
import { formatLongDate } from '../lib/dates';
import { suggestRestedSongs } from '../lib/suggestions';
import { unavailableFor, unavailableNamed } from '../lib/unavailability';
import {
  buildServiceItem,
  findVocalist,
  splitPeople,
  uniqueNames,
  VOICE_ROLES,
  withLeadVocal,
} from '../lib/vocals';
import { buildWhatsAppSetlistMessage, openWhatsAppWithMessage } from '../lib/whatsapp';
import { describeOrder, withOrder } from '../lib/songOrder';
import { CREW_ROLES, MUSICAL_KEYS, type ServicePlan } from '../types';
import { Sheet } from './Sheet';
import { SongOrderSheet } from './SongOrderSheet';

/** For the leader: songs, singers, keys and team of one service. */
export function ServicePlanner({ plan, onClose }: { plan: ServicePlan; onClose: () => void }) {
  const { activeGroup, services, songs, users, unavailability, saveServicePlan } = useApp();
  const [editingPlan, setEditingPlan] = useState<ServicePlan>(() => ({
    ...structuredClone(plan),
    time: plan.time || '10:00',
    autoNotifyEnabled: plan.autoNotifyEnabled !== false,
  }));
  const [saving, run] = useBusy();
  const [suggestTag, setSuggestTag] = useState('');
  const [addSongId, setAddSongId] = useState<string>(songs[0]?.id || '');
  const [orderingIndex, setOrderingIndex] = useState<number | null>(null);
  const [notifySetlist, setNotifySetlist] = useState(true);
  const songMap = useMemo(() => new Map(songs.map((s) => [s.id, s])), [songs]);

  // People who marked this date in advance, to see before assigning them
  const absent = useMemo(
    () => unavailableFor(plan, unavailability, users),
    [plan, unavailability, users]
  );
  const absentNamed = (text: string) => unavailableNamed(text, absent, users, plan.groupId);

  // Names offered as lead voice: this service's voices, then every known singer
  const singerNames = useMemo(
    () =>
      uniqueNames([
        ...VOICE_ROLES.flatMap((role) => splitPeople(editingPlan.crew?.[role] || '')),
        ...songs.flatMap((s) => (s.vocalists || []).map((v) => v.name)),
      ]),
    [songs, editingPlan.crew]
  );

  const tagOptions = useMemo(
    () => uniqueNames(songs.flatMap((s) => s.tags || [])).sort((a, b) => a.localeCompare(b, 'es')),
    [songs]
  );
  const suggestions = useMemo(
    () => suggestRestedSongs(editingPlan, songs, services, suggestTag),
    [editingPlan, songs, services, suggestTag]
  );

  const handleAddItem = (songId: string) => {
    const song = songMap.get(songId);
    if (!song) return;
    const nextItem = buildServiceItem(song, editingPlan.crew?.['Voz principal']);
    setEditingPlan({ ...editingPlan, items: [...editingPlan.items, nextItem] });
  };

  const handleSavePlan = async (e: FormEvent) => {
    e.preventDefault();
    await run(() => saveServicePlan(editingPlan, { notifySetlist }));
    onClose();
  };

  const orderingItem = orderingIndex === null ? undefined : editingPlan.items[orderingIndex];
  const orderingSong = orderingItem && songMap.get(orderingItem.songId);

  return (
    <Sheet title={formatLongDate(plan.date)} onClose={onClose} isForm>
      <form onSubmit={handleSavePlan} className="stack">
        <div className="grid-2">
          <div className="field">
            <label htmlFor="pl-title">Título</label>
            <input
              id="pl-title"
              type="text"
              value={editingPlan.title}
              onChange={(e) => setEditingPlan({ ...editingPlan, title: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="pl-time">Horario</label>
            <input
              id="pl-time"
              type="time"
              value={editingPlan.time || '10:00'}
              onChange={(e) => setEditingPlan({ ...editingPlan, time: e.target.value })}
            />
          </div>
        </div>

        <div className="field">
          <label htmlFor="pl-notes">Notas</label>
          <input
            id="pl-notes"
            type="text"
            placeholder="Ej. Llegar 9:00 para probar sonido"
            value={editingPlan.notes || ''}
            onChange={(e) => setEditingPlan({ ...editingPlan, notes: e.target.value })}
          />
        </div>

        <label className="row-wrap" style={{ cursor: 'pointer', fontSize: '0.9rem' }}>
          <input
            type="checkbox"
            checked={editingPlan.autoNotifyEnabled !== false}
            onChange={(e) =>
              setEditingPlan({ ...editingPlan, autoNotifyEnabled: e.target.checked })
            }
            style={{ width: 18, height: 18, minHeight: 18 }}
          />
          <span>Avisar al equipo 1 hora antes</span>
        </label>

        <label className="row-wrap" style={{ cursor: 'pointer', fontSize: '0.9rem' }}>
          <input
            type="checkbox"
            checked={notifySetlist}
            onChange={(e) => setNotifySetlist(e.target.checked)}
            style={{ width: 18, height: 18, minHeight: 18 }}
          />
          <span>Avisar al equipo que cambió la lista de canciones</span>
        </label>

        {/* Setlist songs */}
        <div className="stack-sm">
          <strong>Canciones ({editingPlan.items.length})</strong>
          <div className="row-wrap" style={{ flexWrap: 'nowrap' }}>
            <select
              aria-label="Seleccionar canción"
              value={addSongId}
              onChange={(e) => setAddSongId(e.target.value)}
              style={{ flex: 1 }}
            >
              {songs.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title} ({s.originalKey})
                </option>
              ))}
            </select>
            <button type="button" className="btn btn-soft" onClick={() => handleAddItem(addSongId)}>
              <Plus size={16} /> Agregar
            </button>
          </div>

          {editingPlan.items.length > 0 && (
            <div className="list-group">
              {editingPlan.items.map((item, idx) => {
                const song = songMap.get(item.songId);
                return (
                  <div
                    key={`${item.songId}-${idx}`}
                    className="list-row"
                    style={{ flexWrap: 'wrap' }}
                  >
                    <div className="list-row-main" style={{ flex: '1 1 100%' }}>
                      <div className="list-row-title">
                        {idx + 1}. {song?.title || 'Canción'}
                      </div>
                      {item.order && (
                        <div className="list-row-sub">{describeOrder(item.order)}</div>
                      )}
                    </div>
                    <div
                      className="list-row-end"
                      style={{ flex: '1 1 100%', flexWrap: 'wrap', justifyContent: 'flex-end' }}
                    >
                      <select
                        aria-label={`Voz principal de ${song?.title || 'la canción'}`}
                        value={item.leadVocal || ''}
                        onChange={(e) => {
                          const next = [...editingPlan.items];
                          next[idx] = withLeadVocal(item, song, e.target.value);
                          setEditingPlan({ ...editingPlan, items: next });
                        }}
                        style={{ padding: '8px 12px', flex: '1 1 160px' }}
                      >
                        <option value="">Sin voz principal</option>
                        {uniqueNames([
                          ...(song?.vocalists || []).map((v) => v.name),
                          ...singerNames,
                          item.leadVocal || '',
                        ]).map((name) => {
                          const known = findVocalist(song, name);
                          return (
                            <option key={name} value={known?.name || name}>
                              {known ? `${known.name} (${known.key})` : name}
                              {absentNamed(name).length > 0 && ', no puede ese día'}
                            </option>
                          );
                        })}
                      </select>
                      <select
                        aria-label="Tono"
                        value={item.key}
                        onChange={(e) => {
                          const next = [...editingPlan.items];
                          next[idx] = { ...next[idx], key: e.target.value };
                          setEditingPlan({ ...editingPlan, items: next });
                        }}
                        style={{ width: 78, padding: '8px' }}
                      >
                        {MUSICAL_KEYS.map((k) => (
                          <option key={k} value={k}>
                            {k}
                          </option>
                        ))}
                      </select>
                      {song && (
                        <button
                          type="button"
                          className={`btn btn-sm btn-icon ${item.order ? 'btn-ink' : 'btn-tinted'}`}
                          aria-label={`Orden de las partes de ${song.title}`}
                          onClick={() => setOrderingIndex(idx)}
                        >
                          <ListOrdered size={16} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-sm btn-icon btn-tinted"
                        disabled={idx === 0}
                        aria-label="Subir"
                        onClick={() => {
                          const next = [...editingPlan.items];
                          [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                          setEditingPlan({ ...editingPlan, items: next });
                        }}
                      >
                        <ArrowUp size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-icon btn-tinted"
                        disabled={idx === editingPlan.items.length - 1}
                        aria-label="Bajar"
                        onClick={() => {
                          const next = [...editingPlan.items];
                          [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
                          setEditingPlan({ ...editingPlan, items: next });
                        }}
                      >
                        <ArrowDown size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-icon btn-danger"
                        aria-label="Quitar"
                        onClick={() => {
                          const next = editingPlan.items.filter((_, i) => i !== idx);
                          setEditingPlan({ ...editingPlan, items: next });
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Rested songs worth bringing back */}
        <details className="surface-tinted">
          <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
            Ideas: canciones que hace tiempo no se tocan
          </summary>
          <div className="stack-sm" style={{ marginTop: 10 }}>
            {tagOptions.length > 0 && (
              <select
                aria-label="Temática de las ideas"
                value={suggestTag}
                onChange={(e) => setSuggestTag(e.target.value)}
              >
                <option value="">Todas las temáticas</option>
                {tagOptions.map((tag) => (
                  <option key={tag} value={tag}>
                    {tag}
                  </option>
                ))}
              </select>
            )}
            {suggestions.length === 0 ? (
              <p className="muted" style={{ margin: 0, fontSize: '0.9rem' }}>
                {suggestTag
                  ? 'No hay canciones de esta temática con 4 semanas o más sin tocar.'
                  : 'No hay canciones con 4 semanas o más sin tocar.'}
              </p>
            ) : (
              suggestions.map(({ song, daysSince }) => (
                <div key={song.id} className="row-between" style={{ flexWrap: 'nowrap' }}>
                  <div className="list-row-main">
                    <div className="list-row-title">{song.title}</div>
                    <div className="list-row-sub">
                      {daysSince === null
                        ? 'Nunca se tocó'
                        : `Hace ${Math.floor(daysSince / 7)} semanas`}
                      {song.tempo === 'rapida' ? ' · Rápida' : ' · Lenta'}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm btn-soft"
                    aria-label={`Agregar ${song.title}`}
                    onClick={() => handleAddItem(song.id)}
                  >
                    <Plus size={14} /> Agregar
                  </button>
                </div>
              ))
            )}
          </div>
        </details>

        {/* Crew */}
        <div className="stack-sm">
          <strong>Equipo</strong>
          {absent.length > 0 && (
            <div className="notice-warn">
              <strong>No pueden ese día:</strong>{' '}
              {absent
                .map((p) => (p.instrument ? `${p.name} (${p.instrument.toLowerCase()})` : p.name))
                .join(', ')}
            </div>
          )}
          <div className="grid-2">
            {CREW_ROLES.map((role) => {
              const cannot = absentNamed(editingPlan.crew?.[role] || '');
              return (
                <div key={role} className="field">
                  <label htmlFor={`crew-${role}`}>{role}</label>
                  <input
                    id={`crew-${role}`}
                    type="text"
                    value={editingPlan.crew?.[role] || ''}
                    placeholder="Nombre"
                    onChange={(e) =>
                      setEditingPlan({
                        ...editingPlan,
                        crew: { ...editingPlan.crew, [role]: e.target.value },
                      })
                    }
                  />
                  {cannot.length > 0 && (
                    <span className="field-warn" role="status">
                      {cannot.map((p) => p.name).join(' y ')} no{' '}
                      {cannot.length > 1 ? 'pueden' : 'puede'} ese día
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="grid-2">
          <BusyButton
            className="btn btn-ok"
            icon={<MessageCircle size={16} />}
            busyLabel="Guardando..."
            onClick={async () => {
              await saveServicePlan(editingPlan, { notifySetlist });
              const msg = buildWhatsAppSetlistMessage(editingPlan, songs, activeGroup?.name);
              openWhatsAppWithMessage(msg);
              onClose();
            }}
          >
            Guardar y enviar
          </BusyButton>
          <BusyButton
            type="submit"
            className="btn btn-primary"
            busy={saving}
            busyLabel="Guardando..."
          >
            Guardar cambios
          </BusyButton>
        </div>
      </form>
      {orderingItem && orderingSong && (
        <SongOrderSheet
          song={orderingSong}
          order={orderingItem.order}
          saveLabel="Usar este orden"
          onSave={(order) => {
            setEditingPlan({
              ...editingPlan,
              items: editingPlan.items.map((it, i) =>
                i === orderingIndex ? withOrder(it, order) : it
              ),
            });
            setOrderingIndex(null);
          }}
          onClose={() => setOrderingIndex(null)}
        />
      )}
    </Sheet>
  );
}
