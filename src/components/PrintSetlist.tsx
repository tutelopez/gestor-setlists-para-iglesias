import { Printer } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../context/AppContext';
import { getSemitoneDiff, parseAndTransposeLyrics } from '../lib/chords';
import { formatLongDate } from '../lib/dates';
import { applySongOrder, describeOrder } from '../lib/songOrder';
import type { ServicePlan } from '../types';
import { ChordSheet } from './ChordSheet';

/** Every song of a service with its chords, in the key of the day. */
function PrintableSetlist({ service }: { service: ServicePlan }) {
  const { songs, activeGroup, churchSettings } = useApp();
  return (
    <div className="print-only">
      <div style={{ textAlign: 'center', marginBottom: 12 }}>
        <strong style={{ fontSize: '1.25rem' }}>{churchSettings.churchName}</strong>
        <div>
          {activeGroup?.name || 'Alabanza'} · {formatLongDate(service.date)} ·{' '}
          {service.time || '10:00'} hs
        </div>
      </div>
      {service.items.map((item, idx) => {
        const song = songs.find((s) => s.id === item.songId);
        if (!song) return null;
        const diff = getSemitoneDiff(song.originalKey, item.key);
        return (
          <div key={`${item.songId}-${idx}`} className={idx > 0 ? 'print-song-page' : ''}>
            <h2>
              {idx + 1}. {song.title} ({item.key})
            </h2>
            <div>
              {song.artist}
              {item.leadVocal ? ` · Voz principal: ${item.leadVocal}` : ''}
            </div>
            {item.order && <div>Orden: {describeOrder(item.order)}</div>}
            {song.rehearsalNotes?.trim() && <div>Nota: {song.rehearsalNotes}</div>}
            <ChordSheet
              lines={applySongOrder(
                parseAndTransposeLyrics(song.lyricsChords, diff, item.key),
                item.order
              )}
              fontSize={14}
            />
          </div>
        );
      })}
    </div>
  );
}

/** Button that prints the setlist with its chords, or saves it as a PDF. */
export function PrintSetlist({ service }: { service: ServicePlan }) {
  const [printing, setPrinting] = useState(false);

  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(false);
    document.body.classList.add('printing');
    window.addEventListener('afterprint', done);
    const id = window.setTimeout(() => window.print(), 80);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('afterprint', done);
      document.body.classList.remove('printing');
    };
  }, [printing]);

  return (
    <>
      <button
        type="button"
        className="icon-circle-btn no-print"
        aria-label="Imprimir o guardar en PDF con acordes"
        onClick={() => setPrinting(true)}
      >
        <Printer size={20} />
      </button>
      {printing && createPortal(<PrintableSetlist service={service} />, document.body)}
    </>
  );
}
