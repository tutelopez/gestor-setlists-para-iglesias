import { Copy, MessageCircle, Printer, Share2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../context/AppContext';
import { getSemitoneDiff, parseAndTransposeLyrics } from '../lib/chords';
import { formatLongDate } from '../lib/dates';
import {
  buildWhatsAppSetlistMessage,
  copyTextToClipboard,
  openWhatsAppWithMessage,
} from '../lib/whatsapp';
import type { ServicePlan } from '../types';
import { ChordSheet } from './ChordSheet';
import { ActionSheet, type SheetAction } from './Sheet';

/** Every song of a service with its chords, in the key of the day. */
export function PrintableSetlist({ service }: { service: ServicePlan }) {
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
            {song.rehearsalNotes?.trim() && <div>Nota: {song.rehearsalNotes}</div>}
            <ChordSheet
              lines={parseAndTransposeLyrics(song.lyricsChords, diff, item.key)}
              fontSize={14}
            />
          </div>
        );
      })}
    </div>
  );
}

/** Share button with its sheet: WhatsApp, copy as text, or PDF with chords. */
export function ShareSetlist({ service }: { service: ServicePlan }) {
  const { songs, activeGroup, showToast } = useApp();
  const [open, setOpen] = useState(false);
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

  const message = () => buildWhatsAppSetlistMessage(service, songs, activeGroup?.name);
  const options: SheetAction[] = [
    {
      icon: MessageCircle,
      title: 'WhatsApp',
      detail: 'La lista con los tonos y quién canta',
      run: () => openWhatsAppWithMessage(message()),
    },
    {
      icon: Copy,
      title: 'Copiar texto',
      detail: 'Para pegarlo donde quieras',
      run: async () => {
        const ok = await copyTextToClipboard(message());
        showToast(ok ? 'Mensaje copiado' : 'No se pudo copiar', ok ? 'ok' : 'err');
      },
    },
    {
      icon: Printer,
      title: 'PDF con acordes',
      detail: 'Para imprimir o guardar',
      run: () => setPrinting(true),
    },
  ];

  return (
    <>
      <button
        type="button"
        className="icon-circle-btn no-print"
        aria-label="Compartir canciones"
        onClick={() => setOpen(true)}
      >
        <Share2 size={20} />
      </button>
      {open && (
        <ActionSheet title="Compartir canciones" actions={options} onClose={() => setOpen(false)} />
      )}
      {printing && createPortal(<PrintableSetlist service={service} />, document.body)}
    </>
  );
}
