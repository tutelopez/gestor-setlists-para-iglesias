import { Flag, Music, RotateCcw, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { sessionsOf } from '../lib/closing';
import { canReopen, isUnderway } from '../lib/service';
import { buildServiceItem, normalizeText } from '../lib/vocals';
import { MUSICAL_KEYS, type ServicePlan, type ServiceSongItem, type Song } from '../types';
import { BusyButton } from './Busy';
import { Sheet } from './Sheet';
import type { OpenSong } from './SongRow';

const CHECKBOX = { width: 24, height: 24, minHeight: 24, flexShrink: 0 };

/** For the leader, after the sermon: any song of the repertoire, ready to play in two taps. */
export function FinalSongSheet({
  service,
  onOpenSong,
  onClose,
}: {
  service: ServicePlan;
  onOpenSong: OpenSong;
  onClose: () => void;
}) {
  const { songs, addFinalSong } = useApp();
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<{ song: Song; item: ServiceSongItem } | null>(null);
  const [replace, setReplace] = useState(true);
  const before = service.items.find((i) => i.final);
  const beforeTitle = before && songs.find((s) => s.id === before.songId)?.title;
  const results = useMemo(() => {
    const q = normalizeText(query);
    return songs
      .filter((s) => [s.title, s.artist, ...(s.tags || [])].some((t) => normalizeText(t).includes(q)))
      .sort((a, b) => a.title.localeCompare(b.title, 'es'));
  }, [songs, query]);

  if (chosen) {
    const { song, item } = chosen;
    const change = (next: Partial<ServiceSongItem>) =>
      setChosen({ song, item: { ...item, ...next } });
    return (
      <Sheet title={song.title} onClose={onClose} isForm>
        <div className="stack">
          {Boolean(song.vocalists?.length) && (
            <div className="field" role="group" aria-label="Quién la canta">
              <span style={{ fontWeight: 600 }}>¿Quién la canta?</span>
              <div className="row-wrap">
                {song.vocalists?.map((v) => (
                  <button
                    key={v.name}
                    type="button"
                    className={`chip ${v.name === item.leadVocal ? 'current' : ''}`}
                    aria-pressed={v.name === item.leadVocal}
                    onClick={() => change({ leadVocal: v.name, key: v.key })}
                  >
                    {v.name} en {v.key}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="field">
            <label htmlFor="final-key">Tono</label>
            <select
              id="final-key"
              value={item.key}
              onChange={(e) => change({ key: e.target.value })}
            >
              {[...new Set([item.key, ...MUSICAL_KEYS])].map((k) => (
                <option key={k} value={k}>
                  {k}
                  {k === song.originalKey ? ' (original)' : ''}
                </option>
              ))}
            </select>
          </div>
          {beforeTitle && (
            <label className="row-wrap" style={{ cursor: 'pointer', flexWrap: 'nowrap' }}>
              <input
                type="checkbox"
                checked={replace}
                onChange={(e) => setReplace(e.target.checked)}
                style={CHECKBOX}
              />
              <span>En lugar de {beforeTitle}</span>
            </label>
          )}
          <BusyButton
            className="btn btn-primary btn-block"
            busyLabel="Agregando..."
            onClick={async () => {
              const items = await addFinalSong(service.id, item, replace);
              if (!items) return;
              onClose();
              onOpenSong(song, item.key, {
                serviceId: service.id,
                items,
                index: items.length - 1,
              });
            }}
          >
            Agregar y abrir
          </BusyButton>
          <button type="button" className="btn btn-tinted btn-block" onClick={() => setChosen(null)}>
            Elegir otra
          </button>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet title="Canción final" onClose={onClose}>
      <search style={{ position: 'relative' }}>
        <Search
          size={20}
          className="muted"
          style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)' }}
        />
        <input
          type="search"
          aria-label="Buscar en el repertorio"
          placeholder="Buscar canción, artista o temática"
          autoCorrect="off"
          spellCheck={false}
          data-autofocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          style={{ paddingLeft: 44 }}
        />
      </search>
      {/* As tall with one result as with many, so that the sheet doesn't jump while typing */}
      <div style={{ height: '50vh', overflowY: 'auto' }}>
        {results.length === 0 && <p className="muted">No está en el repertorio.</p>}
        {results.map((song) => {
          const item = buildServiceItem(song, service.crew?.['Voz principal']);
          return (
            <button
              key={song.id}
              type="button"
              className="list-row"
              style={{ paddingInline: 0 }}
              onClick={() => setChosen({ song, item })}
            >
              <span className="list-row-main">
                <span className="list-row-title">{song.title}</span>
                <span className="list-row-sub" style={{ display: 'block' }}>
                  {song.artist}
                </span>
              </span>
              <span className="key-badge" aria-label={`Tono ${item.key}`}>
                {item.key}
              </span>
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}

/** For the leader: closes the service, leaving out the songs that were not played. */
export function FinishServiceSheet({
  service,
  onFinished,
  onClose,
}: {
  service: ServicePlan;
  onFinished?: () => void;
  onClose: () => void;
}) {
  const { songs, liveSessions, finishService } = useApp();
  const [skipped, setSkipped] = useState<number[]>(() =>
    service.items.flatMap((item, index) => (item.skipped ? [index] : []))
  );
  const isLive = sessionsOf(service, liveSessions).length > 0;

  return (
    <Sheet title="Finalizar servicio" onClose={onClose} isForm>
      <div className="stack">
        {service.items.length > 0 && (
          <fieldset className="stack-sm" style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
            <legend style={{ padding: 0, marginBottom: 8 }}>
              Quita la marca de las canciones que no tocaron.
            </legend>
            <div className="list-group">
              {service.items.map((item, index) => (
                <label
                  key={`${item.songId}-${index}`}
                  className="list-row"
                  style={{ cursor: 'pointer' }}
                >
                  <input
                    type="checkbox"
                    checked={!skipped.includes(index)}
                    onChange={(e) =>
                      setSkipped(
                        e.target.checked ? skipped.filter((i) => i !== index) : [...skipped, index]
                      )
                    }
                    style={CHECKBOX}
                  />
                  <span className="list-row-main">
                    <span className="list-row-title">
                      {songs.find((s) => s.id === item.songId)?.title || 'Canción borrada'}
                    </span>
                    {item.final && (
                      <span className="list-row-sub" style={{ display: 'block' }}>
                        Canción final
                      </span>
                    )}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <p className="muted" style={{ margin: 0 }}>
          Pasa al historial{isLive ? ' y se apaga el atril en vivo de todos' : ''}. Si fue por
          error, lo puedes reabrir.
        </p>
        <BusyButton
          className="btn btn-primary btn-block"
          busyLabel="Finalizando..."
          onClick={async () => {
            if (!(await finishService(service.id, skipped))) return;
            onClose();
            onFinished?.();
          }}
        >
          Finalizar servicio
        </BusyButton>
      </div>
    </Sheet>
  );
}

/** The leader's two actions while a service is on, or the way back once it was closed. */
export function ClosingButtons({
  service,
  onOpenSong,
  className = 'btn btn-tinted on-bg',
}: {
  service: ServicePlan;
  onOpenSong: OpenSong;
  className?: string;
}) {
  const { currentUser, liveSessions, reopenService } = useApp();
  const [open, setOpen] = useState<'final' | 'finish' | null>(null);
  if (currentUser?.role !== 'admin' && currentUser?.role !== 'superadmin') return null;
  const now = new Date();

  if (canReopen(service, now, liveSessions)) {
    return (
      <BusyButton
        className={className}
        icon={<RotateCcw size={18} />}
        onClick={() => reopenService(service.id)}
      >
        Reabrir servicio
      </BusyButton>
    );
  }
  // The sheet stays open if the service closes by itself in the meantime
  if (!open && !isUnderway(service, now, liveSessions)) return null;
  return (
    <div className="answers no-print">
      <button type="button" className={className} onClick={() => setOpen('final')}>
        <Music size={18} /> Canción final
      </button>
      <button type="button" className={className} onClick={() => setOpen('finish')}>
        <Flag size={18} /> Finalizar
      </button>
      {open === 'final' && (
        <FinalSongSheet service={service} onOpenSong={onOpenSong} onClose={() => setOpen(null)} />
      )}
      {open === 'finish' && <FinishServiceSheet service={service} onClose={() => setOpen(null)} />}
    </div>
  );
}
