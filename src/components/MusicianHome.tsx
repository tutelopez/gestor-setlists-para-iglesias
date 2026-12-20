import React, { useState } from 'react';
import { Bell, Calendar, ChevronDown, ChevronUp, Clock, Copy, ExternalLink, Lightbulb, Maximize2, MessageCircle, Music, Printer, Sparkles } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { daysUntilDate, formatSpanishDate } from '../lib/dates';
import { getSemitoneDiff, parseAndTransposeLyrics } from '../lib/chords';
import { buildWhatsAppSetlistMessage, copyTextToClipboard, openWhatsAppWithMessage } from '../lib/whatsapp';
import { CREW_ROLES, type Song } from '../types';
import type { StageQueueContext } from './SongDetail';
import { ChordSheet } from './ChordSheet';

interface MusicianHomeProps {
  onOpenSong: (song: Song, overrideKey?: string, queue?: StageQueueContext | null, stageMode?: boolean) => void;
  onGoProposals: () => void;
  onGoSchedule: () => void;
}

export function MusicianHome({ onOpenSong, onGoProposals, onGoSchedule }: MusicianHomeProps) {
  const { activeGroup, activeGroupId, nextSundayISO, services, songs, proposals, churchSettings, toggleCrewConfirmation, showToast } = useApp();
  const [showAllChords, setShowAllChords] = useState(false);

  const todayISO = new Date().toISOString().slice(0, 10);
  const upcomingGroupServices = services
    .filter((s) => s.groupId === activeGroupId && s.date >= todayISO)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time || '10:00').localeCompare(b.time || '10:00'));

  const nextService =
    upcomingGroupServices[0] ||
    services.find((s) => s.groupId === activeGroupId && s.date === nextSundayISO);

  const displayDate = nextService?.date || nextSundayISO;
  const daysLeft = daysUntilDate(displayDate);
  const upcomingEvents = upcomingGroupServices.filter((s) => s.type === 'event' && s.id !== nextService?.id);
  const pendingProposals = proposals.filter(
    (p) => p.groupId === activeGroupId && p.status === 'pending'
  );

  const songMap = new Map(songs.map((s) => [s.id, s]));

  return (
    <div className="stack">
      <section className="card-hero stack">
        <div className="row-between">
          <div>
            <div className="row-wrap" style={{ marginBottom: 8 }}>
              <span className="pill pill-accent">
                {nextService?.type === 'event' ? <Sparkles size={14} /> : <Calendar size={14} />}
                {nextService?.type === 'event' ? 'Próximo Evento Especial' : 'Próximo Servicio'} ·{' '}
                {daysLeft === 0 ? '¡Hoy!' : daysLeft === 1 ? 'Mañana' : `En ${daysLeft} días`}
              </span>
              <span className="pill">
                <Clock size={14} /> {nextService?.time || '10:00'} hs
              </span>
              {nextService?.autoNotifyEnabled !== false && (
                <span className="pill pill-ok">
                  <Bell size={13} /> Aviso auto 1h antes
                </span>
              )}
            </div>
            <h2 style={{ border: 'none', padding: 0, fontSize: '1.6rem', textTransform: 'capitalize' }}>
              {formatSpanishDate(displayDate)}
            </h2>
            <p className="muted" style={{ margin: '4px 0 0' }}>
              {activeGroup?.name || 'Alabanza Domingos'} · {nextService?.title || 'Culto Dominical · Iglesia Puerta del Cielo'}
            </p>
          </div>

          <div className="row-wrap no-print">
            {nextService && nextService.items.length > 0 && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const first = nextService.items[0];
                  const firstSong = songMap.get(first.songId);
                  if (!firstSong) return;
                  onOpenSong(
                    firstSong,
                    first.key,
                    { serviceId: nextService.id, items: nextService.items, index: 0 },
                    true
                  );
                }}
              >
                <Maximize2 size={16} /> Modo Escenario
              </button>
            )}
            <button type="button" className="btn btn-soft" onClick={onGoProposals}>
              <Lightbulb size={16} /> Proponer canción
              {pendingProposals.length > 0 && <span className="pill pill-accent">{pendingProposals.length}</span>}
            </button>
            {nextService && (
              <>
                <button
                  type="button"
                  className="btn btn-ok"
                  onClick={() => {
                    const msg = buildWhatsAppSetlistMessage(nextService, songs, activeGroup?.name);
                    openWhatsAppWithMessage(msg);
                  }}
                >
                  <MessageCircle size={16} /> Enviar a WhatsApp
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  title="Copiar mensaje formateado para WhatsApp"
                  onClick={async () => {
                    const msg = buildWhatsAppSetlistMessage(nextService, songs, activeGroup?.name);
                    const ok = await copyTextToClipboard(msg);
                    showToast(ok ? 'Mensaje copiado listo para pegar en WhatsApp' : 'No se pudo copiar', ok ? 'ok' : 'err');
                  }}
                >
                  <Copy size={15} /> Copiar
                </button>
              </>
            )}
            <button type="button" className="btn btn-primary" onClick={() => window.print()}>
              <Printer size={16} /> PDF
            </button>
          </div>
        </div>

        {nextService?.notes && (
          <div className="card" style={{ background: 'var(--surface)', padding: '12px 14px' }}>
            <strong>Nota del líder:</strong> <span className="muted">{nextService.notes}</span>
          </div>
        )}

        {/* Print-only clean cover header */}
        <div className="print-only" style={{ textAlign: 'center', marginBottom: 12 }}>
          <strong style={{ fontSize: '1.2rem' }}>{churchSettings.churchName}</strong>
          <div className="muted">{activeGroup?.name || 'Alabanza Domingos'}</div>
        </div>

        {/* Servidores del domingo con confirmación interactiva */}
        <div className="crew-box">
          <div className="row-between" style={{ marginBottom: 8 }}>
            <h4 style={{ margin: 0 }}>Servidores · Próximo Domingo</h4>
            <span className="muted no-print" style={{ fontSize: '0.78rem' }}>
              Toca tu rol para confirmar asistencia (✓ / ✕)
            </span>
          </div>
          <div className="crew-chips">
            {CREW_ROLES.map((role) => {
              const person = nextService?.crew?.[role] || '—';
              const status = nextService?.crewConfirmations?.[role] || 'pending';
              const isAssigned = person !== '—' && person.trim().length > 0;
              const nextStatus =
                status === 'pending' ? 'confirmed' : status === 'confirmed' ? 'declined' : 'pending';
              return isAssigned && nextService ? (
                <button
                  key={role}
                  type="button"
                  className={`crew-chip-btn ${status}`}
                  title="Clic para cambiar estado: Confirmado / No puedo / Pendiente"
                  onClick={() => toggleCrewConfirmation(nextService.id, role, nextStatus)}
                >
                  <span>
                    {role}: <strong>{person}</strong>
                  </span>
                  <span>{status === 'confirmed' ? '✓' : status === 'declined' ? '✕' : '•'}</span>
                </button>
              ) : (
                <span key={role} className="crew-chip">
                  {role}: <strong>{person}</strong>
                </span>
              );
            })}
          </div>
        </div>

        {/* Setlist del próximo domingo */}
        <div className="stack" style={{ gap: 10 }}>
          <div className="row-between">
            <h3>Canciones para este domingo ({nextService?.items.length || 0})</h3>
            {nextService && nextService.items.length > 0 && (
              <button
                type="button"
                className="btn btn-sm no-print"
                onClick={() => setShowAllChords((v) => !v)}
              >
                {showAllChords ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                {showAllChords ? 'Ocultar letras y acordes' : 'Ver todas las letras y acordes'}
              </button>
            )}
          </div>

          {!nextService || nextService.items.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', padding: 28 }}>
              <Music size={32} color="var(--muted)" style={{ marginBottom: 8 }} />
              <p style={{ margin: '0 0 10px' }}>
                Aún no se cargaron canciones para este domingo.
              </p>
              <button type="button" className="btn btn-primary" onClick={onGoProposals}>
                <Lightbulb size={16} /> Proponer una canción al líder
              </button>
            </div>
          ) : (
            <div className="stack" style={{ gap: 8 }}>
              {nextService.items.map((item, idx) => {
                const song = songMap.get(item.songId);
                if (!song) return null;
                return (
                  <div
                    key={`${item.songId}-${idx}`}
                    className="song-row"
                    onClick={() =>
                      onOpenSong(song, item.key, {
                        serviceId: nextService.id,
                        items: nextService.items,
                        index: idx,
                      })
                    }
                  >
                    <div className="song-row-main">
                      <div className="song-row-title">
                        {idx + 1}. {song.title}
                      </div>
                      <div className="song-row-meta">
                        {song.artist}
                        {item.notes ? ` · ${item.notes}` : ''}
                      </div>
                    </div>
                    <div className="song-row-right">
                      <span className="pill pill-accent">Tono {item.key}</span>
                      <span className="pill">{song.tempo === 'rapida' ? 'Rápida' : 'Lenta'}</span>
                      {song.youtubeUrl && (
                        <a
                          href={song.youtubeUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="btn btn-sm no-print"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <ExternalLink size={14} /> Escuchar
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Inline chords when toggled */}
        {showAllChords && nextService && nextService.items.length > 0 && (
          <div className="stack" style={{ marginTop: 10 }}>
            {nextService.items.map((item, idx) => {
              const song = songMap.get(item.songId);
              if (!song) return null;
              const diff = getSemitoneDiff(song.originalKey, item.key);
              const parsed = parseAndTransposeLyrics(song.lyricsChords, diff, item.key);
              return (
                <div key={`chart-${item.songId}-${idx}`} className="print-song-page">
                  {idx > 0 && <hr className="song-divider no-print" />}
                  <div className="row-between" style={{ marginBottom: 8 }}>
                    <h4>
                      {idx + 1}. {song.title} — <span className="muted">{song.artist}</span>
                    </h4>
                    <span className="pill pill-accent">Tono: {item.key}</span>
                  </div>
                  {song.rehearsalNotes?.trim() && (
                    <div className="rehearsal-box" style={{ marginBottom: 8 }}>
                      <strong>Notas:</strong> {song.rehearsalNotes}
                    </div>
                  )}
                  <ChordSheet lines={parsed} fontSize={14} />
                </div>
              );
            })}
          </div>
        )}
      </section>

      {upcomingEvents.length > 0 && (
        <section className="card stack" style={{ gap: 8 }}>
          <div className="row-between">
            <h3>
              <Sparkles size={17} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              Próximos Eventos Especiales ({upcomingEvents.length})
            </h3>
            <button type="button" className="btn btn-sm" onClick={onGoSchedule}>
              Ver todos →
            </button>
          </div>
          {upcomingEvents.slice(0, 3).map((ev) => (
            <div key={ev.id} className="song-row" onClick={onGoSchedule}>
              <div className="song-row-main">
                <div className="song-row-title">{ev.title}</div>
                <div className="song-row-meta" style={{ textTransform: 'capitalize' }}>
                  {formatSpanishDate(ev.date)} · {ev.time || '19:30'} hs · {ev.items.length} canción(es)
                </div>
              </div>
              <span className="pill pill-accent">Evento</span>
            </div>
          ))}
        </section>
      )}

      <div className="row-between no-print">
        <span className="muted" style={{ fontSize: '0.9rem' }}>
          ¿Quieres ver los domingos siguientes del mes?
        </span>
        <button type="button" className="btn btn-sm" onClick={onGoSchedule}>
          Ver cronograma completo →
        </button>
      </div>
    </div>
  );
}
