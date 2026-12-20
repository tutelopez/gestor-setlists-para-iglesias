import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bell,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Edit3,
  MessageCircle,
  Plus,
  Printer,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatSpanishDate, formatSpanishMonthYear, getNextSundayISO, getUpcomingSundays } from '../lib/dates';
import { getSemitoneDiff, parseAndTransposeLyrics } from '../lib/chords';
import { buildWhatsAppSetlistMessage, copyTextToClipboard, openWhatsAppWithMessage } from '../lib/whatsapp';
import {
  CREW_ROLES,
  MUSICAL_KEYS,
  type ServicePlan,
  type ServiceSongItem,
  type ServiceType,
  type Song,
} from '../types';
import type { StageQueueContext } from './SongDetail';
import { ChordSheet } from './ChordSheet';

interface ScheduleViewProps {
  onOpenSong: (song: Song, overrideKey?: string, queue?: StageQueueContext | null, stageMode?: boolean) => void;
}

export function ScheduleView({ onOpenSong }: ScheduleViewProps) {
  const {
    currentUser,
    activeGroup,
    activeGroupId,
    services,
    songs,
    saveServicePlan,
    deleteServicePlan,
    createEventPlans,
    recordServicePlayed,
    toggleCrewConfirmation,
    showToast,
  } = useApp();
  const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'superadmin';
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [filterType, setFilterType] = useState<'all' | 'sunday' | 'event'>('all');

  // Planner modal state
  const plannerDialogRef = useRef<HTMLDialogElement>(null);
  const [editingPlan, setEditingPlan] = useState<ServicePlan | null>(null);
  const [addSongId, setAddSongId] = useState<string>(songs[0]?.id || '');

  // Create Service / Special Event modal state
  const createDialogRef = useRef<HTMLDialogElement>(null);
  const [newType, setNewType] = useState<ServiceType>('event');
  const [newTitle, setNewTitle] = useState('');
  const [newStartDate, setNewStartDate] = useState(() => getNextSundayISO());
  const [newEndDate, setNewEndDate] = useState('');
  const [newTime, setNewTime] = useState('10:00');
  const [newNotes, setNewNotes] = useState('');
  const [splitMultiDay, setSplitMultiDay] = useState(true);
  const [autoNotify, setAutoNotify] = useState(true);

  const upcomingSundays = useMemo(() => getUpcomingSundays(6), []);
  const songMap = useMemo(() => new Map(songs.map((s) => [s.id, s])), [songs]);

  // Merge stored services/events for this group + auto-generated upcoming Sundays
  const allPlans = useMemo(() => {
    const groupServices = services.filter((s) => s.groupId === activeGroupId);
    const result: ServicePlan[] = [...groupServices];

    for (const date of upcomingSundays) {
      const hasSundayOnDate = groupServices.some(
        (s) => s.date === date && (s.type || 'sunday') === 'sunday'
      );
      if (!hasSundayOnDate) {
        const crew: Record<string, string> = {};
        for (const r of CREW_ROLES) crew[r] = '—';
        result.push({
          id: `${activeGroupId}_${date}`,
          groupId: activeGroupId,
          type: 'sunday',
          date,
          time: '10:00',
          title: 'Culto Dominical · Iglesia Puerta del Cielo',
          items: [],
          crew,
          autoNotifyEnabled: true,
          updatedAt: '',
        });
      }
    }

    return result
      .filter((p) => {
        if (filterType === 'all') return true;
        return (p.type || 'sunday') === filterType;
      })
      .sort((a, b) => a.date.localeCompare(b.date) || (a.time || '10:00').localeCompare(b.time || '10:00'));
  }, [upcomingSundays, services, activeGroupId, filterType]);

  // Group by Spanish month-year
  const grouped = useMemo(() => {
    const map = new Map<string, ServicePlan[]>();
    for (const plan of allPlans) {
      const label = formatSpanishMonthYear(plan.date);
      const list = map.get(label) || [];
      list.push(plan);
      map.set(label, list);
    }
    return Array.from(map.entries());
  }, [allPlans]);

  const openPlanner = (plan: ServicePlan) => {
    setEditingPlan(
      JSON.parse(
        JSON.stringify({
          ...plan,
          time: plan.time || '10:00',
          autoNotifyEnabled: plan.autoNotifyEnabled !== false,
        })
      ) as ServicePlan
    );
    setAddSongId(songs[0]?.id || '');
    plannerDialogRef.current?.showModal();
  };

  const openCreateModal = (type: ServiceType) => {
    setNewType(type);
    setNewTitle(type === 'sunday' ? 'Culto Dominical' : '');
    setNewStartDate(getNextSundayISO());
    setNewEndDate('');
    setNewTime(type === 'sunday' ? '10:00' : '19:30');
    setNewNotes('');
    setSplitMultiDay(true);
    setAutoNotify(true);
    createDialogRef.current?.showModal();
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newStartDate) return;
    await createEventPlans({
      type: newType,
      title: newTitle,
      eventName: newType === 'event' ? newTitle : undefined,
      startDate: newStartDate,
      endDate: newEndDate || undefined,
      time: newTime || '10:00',
      notes: newNotes,
      autoNotifyEnabled: autoNotify,
      splitMultiDay,
    });
    createDialogRef.current?.close();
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
    plannerDialogRef.current?.close();
  };

  return (
    <div className="stack">
      <div className="row-between">
        <h2>Cronograma y Eventos</h2>
        {isAdmin && (
          <div className="row-wrap">
            <button type="button" className="btn btn-sm btn-soft" onClick={() => openCreateModal('sunday')}>
              <CalendarPlus size={15} /> Nuevo Servicio Dominical
            </button>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => openCreateModal('event')}>
              <Sparkles size={15} /> Nuevo Evento Especial
            </button>
          </div>
        )}
      </div>

      {/* Filter pills */}
      <div className="row-wrap">
        <button
          type="button"
          className={`btn btn-sm ${filterType === 'all' ? 'btn-primary' : ''}`}
          onClick={() => setFilterType('all')}
        >
          Todos ({allPlans.length})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${filterType === 'sunday' ? 'btn-primary' : ''}`}
          onClick={() => setFilterType('sunday')}
        >
          <Calendar size={14} /> Domingos
        </button>
        <button
          type="button"
          className={`btn btn-sm ${filterType === 'event' ? 'btn-primary' : ''}`}
          onClick={() => setFilterType('event')}
        >
          <Sparkles size={14} /> Eventos Especiales
        </button>
      </div>

      {grouped.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: 28 }}>
          <p className="muted" style={{ margin: 0 }}>
            No hay eventos cargados en esta categoría todavía.
          </p>
        </div>
      ) : (
        grouped.map(([monthLabel, plans]) => (
          <section key={monthLabel} className="stack">
            <h3 style={{ textTransform: 'capitalize', color: 'var(--muted)' }}>{monthLabel}</h3>

            {plans.map((plan) => {
              const expanded = Boolean(expandedIds[plan.id]);
              const isEvent = plan.type === 'event';
              const dateText = plan.endDate
                ? `${formatSpanishDate(plan.date)} al ${formatSpanishDate(plan.endDate)}`
                : formatSpanishDate(plan.date);

              return (
                <article
                  key={plan.id}
                  className={`card ${isEvent ? 'card-hero' : 'card-accent'} stack`}
                >
                  <div className="row-between">
                    <div>
                      <div className="row-wrap" style={{ marginBottom: 6 }}>
                        <span className={`pill ${isEvent ? 'pill-accent' : ''}`}>
                          {isEvent ? <Sparkles size={13} /> : <Calendar size={13} />}
                          {isEvent ? 'Evento Especial' : 'Servicio Dominical'}
                        </span>
                        <span className="pill">
                          <Clock size={13} /> {plan.time || '10:00'} hs
                        </span>
                        {plan.autoNotifyEnabled !== false && (
                          <span className={`pill ${plan.reminderSentAt ? 'pill-ok' : 'pill-soft'}`}>
                            <Bell size={13} />
                            {plan.reminderSentAt ? 'Recordatorio enviado' : 'Push auto 1h antes'}
                          </span>
                        )}
                      </div>
                      <h3 style={{ textTransform: 'capitalize' }}>{dateText}</h3>
                      <span className="muted" style={{ fontSize: '0.9rem' }}>
                        {plan.title}
                      </span>
                    </div>

                    <div className="row-wrap no-print">
                      {plan.items.length > 0 && (
                        <>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() =>
                              setExpandedIds((prev) => ({ ...prev, [plan.id]: !prev[plan.id] }))
                            }
                          >
                            {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                            {expanded ? 'Ocultar letras' : 'Ver letras'}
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
                              showToast(
                                ok ? 'Mensaje copiado para WhatsApp' : 'No se pudo copiar',
                                ok ? 'ok' : 'err'
                              );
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
                          <CheckCircle2 size={15} /> Tocado
                        </button>
                      )}
                      {isAdmin && (
                        <button type="button" className="btn btn-sm btn-primary" onClick={() => openPlanner(plan)}>
                          <Edit3 size={15} /> Planificar
                        </button>
                      )}
                      {isAdmin && plan.updatedAt && (
                        <button
                          type="button"
                          className="btn btn-sm btn-danger btn-icon"
                          title="Eliminar servicio / evento"
                          onClick={() => {
                            if (window.confirm(`¿Eliminar "${plan.title}"?`)) {
                              void deleteServicePlan(plan.id);
                            }
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>

                  {plan.notes && (
                    <div className="muted" style={{ fontSize: '0.88rem' }}>
                      <strong>Nota:</strong> {plan.notes}
                    </div>
                  )}

                  {/* Servidores con confirmación */}
                  <div className="crew-box">
                    <h4>Servidores · {isEvent ? 'Evento' : 'Domingo'}</h4>
                    <div className="crew-chips">
                      {CREW_ROLES.map((role) => {
                        const person = plan.crew?.[role] || '—';
                        const status = plan.crewConfirmations?.[role] || 'pending';
                        const isAssigned = person !== '—' && person.trim().length > 0;
                        const nextStatus =
                          status === 'pending'
                            ? 'confirmed'
                            : status === 'confirmed'
                              ? 'declined'
                              : 'pending';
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
                      Sin canciones asignadas aún. {isAdmin ? 'Toca "Planificar" para armar la setlist.' : ''}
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
        ))
      )}

      {/* Create Service / Special Event Modal */}
      <dialog ref={createDialogRef} aria-labelledby="create-evt-title">
        <form onSubmit={handleCreateSubmit} className="stack">
          <div className="row-between">
            <h1 id="create-evt-title" style={{ fontSize: '1.3rem' }}>
              {newType === 'event' ? 'Crear Evento Especial' : 'Crear Servicio Dominical'}
            </h1>
            <button
              type="button"
              className="btn btn-sm btn-icon"
              aria-label="Cerrar"
              onClick={() => createDialogRef.current?.close()}
            >
              <X size={16} />
            </button>
          </div>

          <div className="row-wrap">
            <button
              type="button"
              className={`btn btn-sm ${newType === 'sunday' ? 'btn-primary' : ''}`}
              onClick={() => {
                setNewType('sunday');
                if (!newTitle) setNewTitle('Culto Dominical');
                setNewTime('10:00');
              }}
            >
              <Calendar size={14} /> Servicio Dominical
            </button>
            <button
              type="button"
              className={`btn btn-sm ${newType === 'event' ? 'btn-primary' : ''}`}
              onClick={() => {
                setNewType('event');
                if (newTitle === 'Culto Dominical') setNewTitle('');
                setNewTime('19:30');
              }}
            >
              <Sparkles size={14} /> Evento Especial (1 o varios días)
            </button>
          </div>

          {newType === 'event' && (
            <div className="row-wrap">
              <span className="muted" style={{ fontSize: '0.78rem' }}>Ejemplos rápidos:</span>
              {['Día de Pentecostés', 'Semana Santa', 'Congreso de Alabanza', 'Vigilia Especial'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className="btn btn-sm btn-soft"
                  onClick={() => setNewTitle(preset)}
                >
                  {preset}
                </button>
              ))}
            </div>
          )}

          <div className="field">
            <label htmlFor="ev-title">Nombre del servicio o evento *</label>
            <input
              id="ev-title"
              type="text"
              required
              placeholder="Ej. Semana Santa · Noche de Adoración"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
            />
          </div>

          <div className="grid-3">
            <div className="field">
              <label htmlFor="ev-start">Fecha de inicio *</label>
              <input
                id="ev-start"
                type="date"
                required
                value={newStartDate}
                onChange={(e) => setNewStartDate(e.target.value)}
              />
            </div>

            {newType === 'event' && (
              <div className="field">
                <label htmlFor="ev-end">Fecha de fin (si son varios días)</label>
                <input
                  id="ev-end"
                  type="date"
                  min={newStartDate}
                  value={newEndDate}
                  onChange={(e) => setNewEndDate(e.target.value)}
                />
              </div>
            )}

            <div className="field">
              <label htmlFor="ev-time">Horario del servicio *</label>
              <input
                id="ev-time"
                type="time"
                required
                value={newTime}
                onChange={(e) => setNewTime(e.target.value)}
              />
            </div>
          </div>

          {newType === 'event' && newEndDate && newEndDate > newStartDate && (
            <label className="row-wrap" style={{ cursor: 'pointer', fontSize: '0.9rem' }}>
              <input
                type="checkbox"
                checked={splitMultiDay}
                onChange={(e) => setSplitMultiDay(e.target.checked)}
                style={{ width: 20, height: 20, minHeight: 20 }}
              />
              <span>
                Crear una setlist independiente por cada día del evento (Día 1, Día 2, Día 3...)
              </span>
            </label>
          )}

          <label className="row-wrap" style={{ cursor: 'pointer', fontSize: '0.9rem' }}>
            <input
              type="checkbox"
              checked={autoNotify}
              onChange={(e) => setAutoNotify(e.target.checked)}
              style={{ width: 20, height: 20, minHeight: 20 }}
            />
            <span>
              <strong>Notificación push automática 1 hora antes</strong> con el recordatorio de la setlist
            </span>
          </label>

          <div className="field">
            <label htmlFor="ev-notes">Notas / Horario de ensayo (opcional)</label>
            <input
              id="ev-notes"
              type="text"
              placeholder="Ej. Prueba de sonido 1 hora antes · Vestimenta formal"
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
            />
          </div>

          <div className="row-between" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={() => createDialogRef.current?.close()}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary">
              <CalendarPlus size={16} /> Crear y programar recordatorio
            </button>
          </div>
        </form>
      </dialog>

      {/* Admin Planner Modal */}
      <dialog ref={plannerDialogRef} aria-labelledby="planner-title">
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
                onClick={() => plannerDialogRef.current?.close()}
              >
                <X size={16} />
              </button>
            </div>

            <div className="grid-3">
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
                <label htmlFor="pl-time">Horario</label>
                <input
                  id="pl-time"
                  type="time"
                  value={editingPlan.time || '10:00'}
                  onChange={(e) => setEditingPlan({ ...editingPlan, time: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="pl-notes">Notas / Ensayo</label>
                <input
                  id="pl-notes"
                  type="text"
                  placeholder="Ej. Ensayo sábado 18:30 hs"
                  value={editingPlan.notes || ''}
                  onChange={(e) => setEditingPlan({ ...editingPlan, notes: e.target.value })}
                />
              </div>
            </div>

            <label className="row-wrap" style={{ cursor: 'pointer', fontSize: '0.88rem' }}>
              <input
                type="checkbox"
                checked={editingPlan.autoNotifyEnabled !== false}
                onChange={(e) =>
                  setEditingPlan({ ...editingPlan, autoNotifyEnabled: e.target.checked })
                }
                style={{ width: 18, height: 18, minHeight: 18 }}
              />
              <span>🔔 Enviar notificación push automática 1 hora antes ({editingPlan.time || '10:00'} hs)</span>
            </label>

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
              <button type="button" className="btn" onClick={() => plannerDialogRef.current?.close()}>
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
                  plannerDialogRef.current?.close();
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
