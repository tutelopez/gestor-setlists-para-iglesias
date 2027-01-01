import { Headphones, Mic2, Share2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { useApp } from '../context/AppContext';
import { hasVersion, parseReferenceAudio } from '../lib/audio';
import type { StageQueueContext } from '../lib/stageQueue';
import type { ServicePlan, Song } from '../types';
import { FreeShowExport } from './FreeShowExport';
import { PrintSetlist } from './PrintSetlist';
import { WhatsAppShare } from './WhatsAppShare';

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
  tags?: string[];
  onOpen: () => void;
}

export function SongRow({ title, songKey, detail, labels, tags, onOpen }: SongRowProps) {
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
            {tags?.map((tag) => (
              <span key={tag} className="pill">
                {tag}
              </span>
            ))}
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
  onOpenSong: OpenSong;
}

/** The songs of a service, in playing order. */
export function SetlistCard({ service, title, onOpenSong }: SetlistCardProps) {
  const { songs } = useApp();
  // One song with a link to listen to makes room for it in every row, so that the keys line up
  const anyAudio = service.items.some((item) =>
    hasVersion(parseReferenceAudio(songs.find((s) => s.id === item.songId)?.youtubeUrl))
  );
  return (
    <section className="list-group">
      <div className="list-head">
        <h2>{title}</h2>
        <span className="row-wrap" style={{ flexWrap: 'nowrap', gap: 0 }}>
          <FreeShowExport service={service} />
          <PrintSetlist service={service} />
          <WhatsAppShare
            service={service}
            label="Compartir por WhatsApp"
            className="icon-circle-btn no-print"
          >
            <Share2 size={20} />
          </WhatsAppShare>
        </span>
      </div>
      {service.items.map((item, index) => {
        const song = songs.find((s) => s.id === item.songId);
        if (!song) return null;
        const audio = parseReferenceAudio(song.youtubeUrl);
        const row = (
          <SongRow
            key={`${item.songId}-${index}`}
            title={song.title}
            songKey={item.key}
            detail={item.notes || song.artist}
            labels={
              (item.leadVocal || item.final || item.skipped) && (
                <>
                  {item.final && <span className="pill">Canción final</span>}
                  {item.skipped && <span className="pill">No se tocó</span>}
                  {item.leadVocal && <LeadPill name={item.leadVocal} />}
                </>
              )
            }
            onOpen={() => openFromSetlist(service, index, songs, onOpenSong)}
          />
        );
        if (!anyAudio) return row;
        return (
          <div key={`${item.songId}-${index}`} className="row-with-link">
            {row}
            {hasVersion(audio) && (
              <a
                className="icon-circle-btn no-print"
                href={audio.href}
                target="_blank"
                rel="noreferrer"
                aria-label={`Escuchar ${song.title}${audio.site ? ` en ${audio.site}` : ''}`}
              >
                <Headphones size={20} />
              </a>
            )}
          </div>
        );
      })}
    </section>
  );
}
