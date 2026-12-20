import React, { useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Calendar, CheckCircle2, ChevronDown, ChevronUp, Copy, Edit3, MessageCircle, Plus, Printer, Trash2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatSpanishDate, formatSpanishMonthYear, getUpcomingSundays } from '../lib/dates';
import { getSemitoneDiff, parseAndTransposeLyrics } from '../lib/chords';
import { buildWhatsAppSetlistMessage, copyTextToClipboard, openWhatsAppWithMessage } from '../lib/whatsapp';
import { CREW_ROLES, MUSICAL_KEYS, type ServicePlan, type ServiceSongItem, type Song } from '../types';
import type { StageQueueContext } from './SongDetail';
import { ChordSheet } from './ChordSheet';

interface ScheduleViewProps {
  onOpenSong: (song: Song, overrideKey?: string, queue?: StageQueueContext | null, stageMode?: boolean) => void;
}

export function ScheduleView({ onOpenSong }: ScheduleViewProps) {
  const { currentUser, activeGroup, activeGroupId, services, songs, saveServicePlan, recordServicePlayed, toggleCrewConfirmation, showToast } = useApp();
  const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'superadmin';
  const [expandedDates, setExpandedDates] = useState<Record<string, boolean>>({});

  // Planner modal state
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [editingPlan, setEditingPlan] = useState<ServicePlan | null>(null);
  const [addSongId, setAddSongId] = useState<string>(songs[0]?.id || '');

  const upcomingSundays = useMemo(() => getUpcomingSundays(6), []);
  const songMap = useMemo(() => new Map(songs.map((s) => [s.id, s])), [songs]);

  // Ensure every upcoming Sunday has a card (every Sunday has a service!)
  const sundayCards = useMemo(() => {
    return upcomingSundays.map((date) => {
      const existing = services.find((s) => s.groupId === activeGroupId && s.date === date);
      if (existing) return existing;
      const crew: Record<string, string> = {};
      for (const r of CREW_ROLES) crew[r] = '—';
      return {
        id: `${activeGroupId}_${date}`,
        groupId: activeGroupId,
        date,
        title: 'Culto Dominical · Iglesia Puerta del Cielo',
        items: [],
        crew,
        updatedAt: '',
      } as ServicePlan;
    });
  }, [upcomingSundays, services, activeGroupId]);

  // Group by Spanish month-year
  const grouped = useMemo(() => {
    const map = new Map<string, ServicePlan[]>();
    for (const plan of sundayCards) {
      const label = formatSpanishMonthYear(plan.date);
      const list = map.get(label) || [];
      list.push(plan);
      map.set(label, list);
    }
    return Array.from(map.entries());
  }, [sundayCards]);

  const openPlanner = (plan: ServicePlan) => {
    setEditingPlan(JSON.parse(JSON.stringify(plan)) as ServicePlan);
    setAddSongId(songs[0]?.id || '');
    dialogRef.current?.showModal();
  };

  const handleAddItem = () => {
    if (!editingPlan || !addSongId) return;
    const song = songMap.get(addSongId);
    if (!song) return;
    const nextItem: ServiceSongItem = { songId: song.id, key: song.originalKey };
    setEditingPlan({ ...editingPlan, items: [...editingPlan.items, nextItem] });
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPlan) return;
    await saveServicePlan(editingPlan);
    dialogRef.current?.close();
  };

  return (
    <div className="stack">
      <div className="row-between">
        <h2>Cronograma de Domingos</h2>
        <span className="pill pill-accent">
          <Calendar size={14} /> Todos los domingos hay servicio
        </span>
      </div>

      {grouped.map(([monthLabel, plans]) => (
        <section key={monthLabel} className="stack">
          <h3 style={{ textTransform: 'capitalize', color: 'var(--muted)' }}>{monthLabel}</h3>

          {plans.map((plan) => {
            const expanded = Boolean(expandedDates[plan.date]);
            return (
              <article key={plan.id} className="card card-accent stack">
                <div className="row-between">
                  <div>
                    <h3 style={{ textTransform: 'capitalize' }}>{formatSpanishDate(plan.date)}</h3>
                    <span className="muted" style={{ fontSize: '0.88rem' }}>{plan.title}</span>
                  </div>
                  <div className="row-wrap no-print">
                    {plan.items.length > 0 && (
                      <>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() =>
                            setExpandedDates((prev) => ({ ...prev, [plan.date]: !prev[plan.date] }))
                          }
                        >
                          {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                          {expanded ? 'Ocultar letras' : 'Ver todas las letras'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-ok"
                          onClick={() => {
                            const msg = buildWhatsAppSetlistMessage(plan, songs, activeGroup?.name);
                            openWhatsAppWithMessage(msg);
                          }}
                        >
                          <MessageCircle size={15} /> WhatsApp
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-icon"
                          title="Copiar mensaje para WhatsApp"
                          onClick={async () => {
                            const msg = buildWhatsAppSetlistMessage(plan, songs, activeGroup?.name);
                            const ok = await copyTextToClipboard(msg);
                            showToast(ok ? 'Mensaje copiado para WhatsApp' : 'No se pudo copiar', ok ? 'ok' : 'err');
                          }}
                        >
                          <Copy size={14} />
                        </button>
                      </>
                    )}
                    <button type="button" className="btn btn-sm btn-soft" onClick={() => window.print()}>
                      <Printer size={15} /> PDF
                    </button>
                    {isAdmin && plan.items.length > 0 && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        title="Sumar +1 al historial de canciones tocadas"
                        onClick={() => recordServicePlayed(plan.id)}
                      >
                        <CheckCircle2 size={15} /> Registrar tocado
                      </button>
                    )}
                    {isAdmin && (
                      <button type="button" className="btn btn-sm btn-primary" onClick={() => openPlanner(plan)}>
                        <Edit3 size={15} /> Planificar
                      </button>
                    )}
                  </div>
                </div>

                {/* Servidores con confirmación */}
                <div className="crew-box">
                  <h4>Servidores · Domingo</h4>
                  <div className="crew-chips">
                    {CREW_ROLES.map((role) => {
                      const person = plan.crew?.[role] || '—';
                      const status = plan.crewConfirmations?.[role] || 'pending';
                      const isAssigned = person !== '—' && person.trim().length > 0;
                      const nextStatus =
                        status === 'pending' ? 'confirmed' : status === 'confirmed' ? 'declined' : 'pending';
                      return isAssigned && plan.updatedAt ? (
                        <button
                          key={role}
                          type="button"
                          className={`crew-chip-btn ${status}`}
                          title="Clic para confirmar asistencia"
                          onClick={() => toggleCrewConfirmation(plan.id, role, nextStatus)}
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

                {/* Setlist items */}
                {plan.items.length === 0 ? (
                  <p className="muted" style={{ margin: 0 }}>
                    Sin canciones asignadas aún para este domingo.
                  </p>
                ) : (
                  <ol style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {plan.items.map((item, idx) => {
                      const song = songMap.get(item.songId);
                      if (!song) return null;
                      return (
                        <li key={`${item.songId}-${idx}`}>
                          <button
                            type="button"
                            onClick={() =>
                              onOpenSong(song, item.key, {
                                serviceId: plan.id,
                                items: plan.items,
                                index: idx,
                              })
                            }
                            style={{
                              background: 'none',
                              border: 'none',
                              color: 'var(--accent)',
                              font: 'inherit',
                              fontWeight: 700,
                              cursor: 'pointer',
                              padding: 0,
                              textDecoration: 'underline',
                            }}
                          >
                            {song.title}
                          </button>{' '}
                          <span className="muted">
                            · tono <strong>{item.key}</strong> · {song.tempo}
                            {item.notes ? ` · ${item.notes}` : ''}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                )}

                {expanded && plan.items.length > 0 && (
                  <div className="stack">
                    {plan.items.map((item, idx) => {
                      const song = songMap.get(item.songId);
                      if (!song) return null;
                      const diff = getSemitoneDiff(song.originalKey, item.key);
                      const parsed = parseAndTransposeLyrics(song.lyricsChords, diff, item.key);
                      return (
                        <div key={`exp-${item.songId}-${idx}`} className="print-song-page">
                          <hr className="song-divider no-print" />
                          <div className="row-between" style={{ marginBottom: 8 }}>
                            <strong>
                              {idx + 1}. {song.title} ({song.artist})
                            </strong>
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
              </article>
            );
          })}
        </section>
      ))}

      {/* Admin Planner Modal */}
      <dialog ref={dialogRef} aria-labelledby="planner-title">
        {editingPlan && (
          <form onSubmit={handleSavePlan} className="stack">
            <div className="row-between">
              <h1 id="planner-title" style={{ fontSize: '1.3rem', textTransform: 'capitalize' }}>
                Planificar · {formatSpanishDate(editingPlan.date)}
              </h1>
              <button
                type="button"
                className="btn btn-sm btn-icon"
                aria-label="Cerrar"
                onClick={() => dialogRef.current?.close()}
              >
                <X size={16} />
              </button>
            </div>

            <div className="grid-2">
              <div className="field">
                <label htmlFor="pl-title">Título del servicio</label>
                <input
                  id="pl-title"
                  type="text"
                  value={editingPlan.title}
                  onChange={(e) => setEditingPlan({ ...editingPlan, title: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="pl-notes">Notas / Horario de ensayo</label>
                <input
                  id="pl-notes"
                  type="text"
                  placeholder="Ej. Ensayo sábado 18:30 hs"
                  value={editingPlan.notes || ''}
                  onChange={(e) => setEditingPlan({ ...editingPlan, notes: e.target.value })}
                />
              </div>
            </div>

            {/* Setlist editor */}
            <div className="stack" style={{ gap: 8 }}>
              <strong>Setlist ({editingPlan.items.length} canciones)</strong>
              <div className="row-wrap">
                <select
                  aria-label="Seleccionar canción para agregar"
                  value={addSongId}
                  onChange={(e) => setAddSongId(e.target.value)}
                  style={{ flex: 1 }}
                >
                  {songs.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title} ({s.originalKey}) — {s.artist}
                    </option>
                  ))}
                </select>
                <button type="button" className="btn btn-soft" onClick={handleAddItem}>
                  <Plus size={16} /> Agregar
                </button>
              </div>

              {editingPlan.items.map((item, idx) => {
                const song = songMap.get(item.songId);
                return (
                  <div key={`${item.songId}-${idx}`} className="song-row" style={{ cursor: 'default' }}>
                    <div className="song-row-main">
                      <strong>
                        {idx + 1}. {song?.title || 'Canción'}
                      </strong>
                    </div>
                    <div className="song-row-right">
                      <button
                        type="button"
                        className="btn btn-sm btn-icon"
                        disabled={idx === 0}
                        aria-label="Subir canción"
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
                        className="btn btn-sm btn-icon"
                        disabled={idx === editingPlan.items.length - 1}
                        aria-label="Bajar canción"
                        onClick={() => {
                          const next = [...editingPlan.items];
                          [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
                          setEditingPlan({ ...editingPlan, items: next });
                        }}
                      >
                        <ArrowDown size={14} />
                      </button>
                      <select
                        aria-label="Tono para este servicio"
                        value={item.key}
                        onChange={(e) => {
                          const next = [...editingPlan.items];
                          next[idx] = { ...next[idx], key: e.target.value };
                          setEditingPlan({ ...editingPlan, items: next });
                        }}
                        style={{ width: 88, minHeight: 36, padding: '4px 8px' }}
                      >
                        {MUSICAL_KEYS.map((k) => (
                          <option key={k} value={k}>
                            {k}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger btn-icon"
                        aria-label="Quitar canción"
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

            {/* Crew editor */}
            <div className="stack" style={{ gap: 8 }}>
              <strong>Servidores asignados</strong>
              <div className="grid-2">
                {CREW_ROLES.map((role) => (
                  <div key={role} className="field">
                    <label htmlFor={`crew-${role}`}>{role}</label>
                    <input
                      id={`crew-${role}`}
                      type="text"
                      value={editingPlan.crew?.[role] || ''}
                      placeholder="Nombre del servidor"
                      onChange={(e) =>
                        setEditingPlan({
                          ...editingPlan,
                          crew: { ...editingPlan.crew, [role]: e.target.value },
                        })
                      }
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="row-between" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn" onClick={() => dialogRef.current?.close()}>
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-ok"
                onClick={async () => {
                  if (!editingPlan) return;
                  await saveServicePlan(editingPlan);
                  const msg = buildWhatsAppSetlistMessage(editingPlan, songs, activeGroup?.name);
                  openWhatsAppWithMessage(msg);
                  dialogRef.current?.close();
                }}
              >
                <MessageCircle size={16} /> Guardar y enviar a WhatsApp
              </button>
              <button type="submit" className="btn btn-primary">
                Guardar setlist
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}
