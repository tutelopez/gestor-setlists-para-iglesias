import { Mic2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { useApp } from '../context/AppContext';
import type { ServicePlan, Song } from '../types';
import type { StageQueueContext } from './SongDetail';

export type OpenSong = (
  song: Song,
  overrideKey?: string,
  queue?: StageQueueContext | null,
  stageMode?: boolean
) => void;

/** Who leads a song: the most visible label wherever a song is listed. */
export function LeadPill({ name, large = false }: { name: string; large?: boolean }) {
  return (
    <span className={`pill lead-pill ${large ? 'lead-pill-lg' : ''}`}>
      <Mic2 size={large ? 16 : 14} aria-label="Voz principal" /> {name}
    </span>
  );
}

interface SongRowProps {
  title: string;
  songKey: string;
  detail?: ReactNode;
  labels?: ReactNode;
  onOpen: () => void;
}

export function SongRow({ title, songKey, detail, labels, onOpen }: SongRowProps) {
  return (
    <button type="button" className="list-row" onClick={onOpen}>
      <span className="list-row-main">
        <span className="list-row-title">{title}</span>
        {(labels || detail) && (
          <span className="row-wrap" style={{ gap: '4px 8px', marginTop: 5 }}>
            {labels}
            {detail && (
              <span className="list-row-sub" style={{ marginTop: 0 }}>
                {detail}
              </span>
            )}
          </span>
        )}
      </span>
      <span className="key-badge" aria-label={`Tono ${songKey}`}>
        {songKey}
      </span>
    </button>
  );
}

/** Opens the atril on one song of a service, with the rest of the setlist queued. */
export function openFromSetlist(
  service: ServicePlan,
  index: number,
  songs: Song[],
  onOpenSong: OpenSong
) {
  const item = service.items[index];
  const song = songs.find((s) => s.id === item?.songId);
  if (!song) return;
  onOpenSong(song, item.key, { serviceId: service.id, items: service.items, index }, true);
}

interface SetlistCardProps {
  service: ServicePlan;
  title: string;
  action?: ReactNode;
  onOpenSong: OpenSong;
}

/** The songs of a service, in playing order. */
export function SetlistCard({ service, title, action, onOpenSong }: SetlistCardProps) {
  const { songs } = useApp();
  return (
    <section className="list-group">
      <div className="list-head">
        <h2>{title}</h2>
        {action}
      </div>
      {service.items.map((item, index) => {
        const song = songs.find((s) => s.id === item.songId);
        if (!song) return null;
        return (
          <SongRow
            key={`${item.songId}-${index}`}
            title={song.title}
            songKey={item.key}
            detail={item.notes || song.artist}
            labels={item.leadVocal && <LeadPill name={item.leadVocal} />}
            onOpen={() => openFromSetlist(service, index, songs, onOpenSong)}
          />
        );
      })}
    </section>
  );
}
