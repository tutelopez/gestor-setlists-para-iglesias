import { ChevronRight, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { formatPastDate, pastServices, searchHistory, type PlayedSong } from '../lib/history';
import type { ServicePlan } from '../types';
import { LeadPill, openFromSetlist, SongRow, type OpenSong } from './SongRow';

const PAGE = 10;

interface PlayedSongRowsProps {
  service: ServicePlan;
  played: PlayedSong[];
  onOpenSong: OpenSong;
}

/** Songs of a past service, each with the key and the lead voice it had that day. */
export function PlayedSongRows({ service, played, onOpenSong }: PlayedSongRowsProps) {
  const { songs } = useApp();
  return played.map(({ item, song, index }) => (
    <SongRow
      key={`${song.id}-${index}`}
      title={song.title}
      songKey={item.key}
      detail={song.artist}
      labels={item.leadVocal && <LeadPill name={item.leadVocal} />}
      onOpen={() => openFromSetlist(service, index, songs, onOpenSong)}
    />
  ));
}

interface HistoryViewProps {
  query: string;
  onSearch: (query: string) => void;
  onOpenService: (serviceId: string) => void;
  onOpenSong: OpenSong;
}

/** What was played in each past service, the latest first. */
export function HistoryView({ query, onSearch, onOpenService, onOpenSong }: HistoryViewProps) {
  const { services, songs, activeGroupId, liveSessions } = useApp();
  const [limit, setLimit] = useState(PAGE);
  const past = useMemo(
    () => pastServices(services, activeGroupId, new Date(), liveSessions),
    [services, activeGroupId, liveSessions]
  );
  const results = useMemo(() => searchHistory(past, songs, query), [past, songs, query]);

  return (
    <div className="stack">
      <h1>Historial</h1>

      {past.length > 0 && (
        <search style={{ position: 'relative' }}>
          <Search
            size={20}
            className="muted"
            style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)' }}
          />
          <input
            type="search"
            className="on-bg"
            aria-label="Buscar en el historial por canción, artista o voz"
            autoCorrect="off"
            spellCheck={false}
            placeholder="Buscar canción o voz"
            value={query}
            onChange={(e) => {
              setLimit(PAGE);
              onSearch(e.target.value);
            }}
            style={{ paddingLeft: 44 }}
          />
        </search>
      )}

      {results.length === 0 && (
        <div className="surface-panel" style={{ textAlign: 'center', padding: 28 }}>
          <p className="muted" style={{ margin: 0 }}>
            {past.length === 0
              ? 'Cuando pase el primer servicio, sus canciones quedan aquí.'
              : 'No aparece en ningún servicio anterior.'}
          </p>
        </div>
      )}

      {results.slice(0, limit).map(({ service, played }) => (
        <section key={service.id} className="list-group">
          <button type="button" className="list-row" onClick={() => onOpenService(service.id)}>
            <span className="list-row-main">
              <span className="list-row-title" style={{ fontSize: '1.125rem' }}>
                {formatPastDate(service.date)}
              </span>
              <span className="list-row-sub" style={{ display: 'block' }}>
                {service.title || 'Culto Dominical'}, {service.time || '10:00'} hs
              </span>
            </span>
            <ChevronRight size={20} className="muted" />
          </button>
          {played.length > 0 ? (
            <PlayedSongRows service={service} played={played} onOpenSong={onOpenSong} />
          ) : (
            <p className="muted" style={{ margin: 0, padding: '14px 16px' }}>
              No quedaron canciones anotadas.
            </p>
          )}
        </section>
      ))}

      {results.length > limit && (
        <button
          type="button"
          className="btn btn-tinted on-bg"
          onClick={() => setLimit(limit + PAGE)}
        >
          Ver más servicios
        </button>
      )}
    </div>
  );
}
