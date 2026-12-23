import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bell,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Edit3,
  MessageCircle,
  Mic2,
  Plus,
  Printer,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  formatSpanishDate,
  formatSpanishMonthYear,
  getNextSundayISO,
  getUpcomingSundays,
} from '../lib/dates';
import { suggestRestedSongs } from '../lib/suggestions';
import { buildServiceItem, findVocalist, splitPeople, uniqueNames, VOICE_ROLES, withLeadVocal } from '../lib/vocals';
import { getSemitoneDiff, parseAndTransposeLyrics } from '../lib/chords';
import {
  buildWhatsAppSetlistMessage,
  copyTextToClipboard,
  openWhatsAppWithMessage,
} from '../lib/whatsapp';
import {
  CREW_ROLES,
  MUSICAL_KEYS,
  type ServicePlan,
  type ServiceType,
  type Song,
} from '../types';
import type { StageQueueContext } from './SongDetail';
import { ChordSheet } from './ChordSheet';
import { LeadReplacements } from './LeadReplacements';

interface ScheduleViewProps {
  onOpenSong: (
    song: Song,
    overrideKey?: string,
    queue?: StageQueueContext | null,
    stageMode?: boolean
  ) => void;
}

export function ScheduleView({ onOpenSong }: ScheduleViewProps) {
  const {
    currentUser,
    activeGroup,
    activeGroupId,
    services,
    songs,
    saveServicePlan,
    nudgeUnconfirmedCrew,
    deleteServicePlan,
    createEventPlans,
    recordServicePlayed,
    toggleCrewConfirmation,
    showToast,
  } = useApp();

  const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'superadmin';
  const [expandedChords, setExpandedChords] = useState<Record<string, boolean>>({});
  const [expandedCrew, setExpandedCrew] = useState<Record<string, boolean>>({});
  const [filterType, setFilterType] = useState<'all' | 'sunday' | 'event'>('all');

  // Bottom Sheets
  const plannerDialogRef = useRef<HTMLDialogElement>(null);
  const [editingPlan, setEditingPlan] = useState<ServicePlan | null>(null);
  const [suggestTag, setSuggestTag] = useState('');
  const [addSongId, setAddSongId] = useState<string>(songs[0]?.id || '');

  const createDialogRef = useRef<HTMLDialogElement>(null);
  const [newType, setNewType] = useState<ServiceType>('event');
  const [newTitle, setNewTitle] = useState('');
  const [newStartDate, setNewStartDate] = useState(() => getNextSundayISO());
  const [newEndDate, setNewEndDate] = useState('');
  const [newTime, setNewTime] = useState('10:00');
  const [newNotes, setNewNotes] = useState('');
  const [splitMultiDay, setSplitMultiDay] = useState(true);
  const [autoNotify, setAutoNotify] = useState(true);
  const [notifySetlist, setNotifySetlist] = useState(true);

  const upcomingSundays = useMemo(() => getUpcomingSundays(6), []);
  const songMap = useMemo(() => new Map(songs.map((s) => [s.id, s])), [songs]);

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
          title: 'Culto Dominical',
          items: [],
          crew,
          autoNotifyEnabled: true,
          updatedAt: '',
        });
      }
    }

    return result
      .filter((p) => (filterType === 'all' ? true : (p.type || 'sunday') === filterType))
      .sort(
        (a, b) =>
          a.date.localeCompare(b.date) || (a.time || '10:00').localeCompare(b.time || '10:00')
      );
  }, [upcomingSundays, services, activeGroupId, filterType]);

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

  // Names offered as lead voice: this service's voices, then every known singer
  const singerNames = useMemo(
    () =>
      uniqueNames([
        ...VOICE_ROLES.flatMap((role) => splitPeople(editingPlan?.crew?.[role] || '')),
        ...songs.flatMap((s) => (s.vocalists || []).map((v) => v.name)),
      ]),
    [songs, editingPlan?.crew]
  );

  const tagOptions = useMemo(
    () => uniqueNames(songs.flatMap((s) => s.tags || [])).sort((a, b) => a.localeCompare(b, 'es')),
    [songs]
  );
  const suggestions = useMemo(
    () => (editingPlan ? suggestRestedSongs(editingPlan, songs, services, suggestTag) : []),
    [editingPlan, songs, services, suggestTag]
  );

  const openPlanner = (plan: ServicePlan) => {
    setSuggestTag('');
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
    setNotifySetlist(true);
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

  const handleAddItem = (songId: string) => {
    if (!editingPlan || !songId) return;
    const song = songMap.get(songId);
    if (!song) return;
    const nextItem = buildServiceItem(song, editingPlan.crew?.['Voz principal']);
    setEditingPlan({ ...editingPlan, items: [...editingPlan.items, nextItem] });
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPlan) return;
    await saveServicePlan(editingPlan, { notifySetlist });
    plannerDialogRef.current?.close();
  };

  return (
    <div className="stack">
      <div className="row-between">
        <h1>Agenda y Eventos</h1>
        {isAdmin && (
          <button
            type="button"
            className="btn btn-sm btn-soft"
            onClick={() => openCreateModal('sunday')}
          >
            <CalendarPlus size={14} /> Domingo
          </button>
        )}
      </div>

      <div className="segmented" role="tablist" aria-label="Filtrar agenda">
        <button
          type="button"
          className={`segmented-btn ${filterType === 'all' ? 'active' : ''}`}
          onClick={() => setFilterType('all')}
        >
          Todos
        </button>
        <button
          type="button"
          className={`segmented-btn ${filterType === 'sunday' ? 'active' : ''}`}
          onClick={() => setFilterType('sunday')}
        >
          Domingos
        </button>
        <button
          type="button"
          className={`segmented-btn ${filterType === 'event' ? 'active' : ''}`}
          onClick={() => setFilterType('event')}
        >
          Eventos Especiales
        </button>
      </div>

      {grouped.length === 0 ? (
        <div className="surface-panel" style={{ textAlign: 'center', padding: 28 }}>
          <p className="muted" style={{ margin: 0 }}>
            No hay servicios o eventos en esta categoría.
          </p>
        </div>
      ) : (
        grouped.map(([monthLabel, plans]) => (
          <section key={monthLabel} className="stack-sm">
            <h3 className="muted" style={{ textTransform: 'capitalize' }}>
              {monthLabel}
            </h3>

            {plans.map((plan) => {
              const chordsOpen = Boolean(expandedChords[plan.id]);
              const crewOpen = Boolean(expandedCrew[plan.id]);
              const isEvent = plan.type === 'event';
              const dateText = plan.endDate
                ? `${formatSpanishDate(plan.date)} al ${formatSpanishDate(plan.endDate)}`
                : formatSpanishDate(plan.date);

              const assignedRoles = CREW_ROLES.filter((r) => {
                const p = plan.crew?.[r];
                return Boolean(p && p !== '—' && p.trim().length > 0);
              });
              const confirmedCount = assignedRoles.filter(
                (r) => plan.crewConfirmations?.[r] === 'confirmed'
              ).length;

              return (
                <article
                  key={plan.id}
                  className="surface-panel stack-sm"
                  style={isEvent ? { borderColor: 'var(--accent)' } : undefined}
                >
                  <div className="row-between" style={{ alignItems: 'flex-start' }}>
                    <div style={{ flex: 1, minWidth: 180 }}>
                      <div className="row-wrap" style={{ gap: 6, marginBottom: 6 }}>
                        {isEvent && (
                          <span className="pill pill-accent">
                            <Sparkles size={12} /> Evento Especial
                          </span>
                        )}
                        <span className="pill">
                          <Clock size={12} /> {plan.time || '10:00'} hs
                        </span>
                        {plan.autoNotifyEnabled !== false && (
                          <span className={`pill ${plan.reminderSentAt ? 'pill-ok' : ''}`}>
                            <Bell size={12} />
                            {plan.reminderSentAt ? 'Enviado' : 'Push 1h antes'}
                          </span>
                        )}
                      </div>
                      <h2 style={{ textTransform: 'capitalize', fontSize: '1.12rem' }}>
                        {dateText}
                      </h2>
                      <div className="muted" style={{ fontSize: '0.86rem', marginTop: 2 }}>
                        {plan.title}
                        {plan.notes ? ` · ${plan.notes}` : ''}
                      </div>
                    </div>

                    {isAdmin && (
                      <div className="row-wrap no-print" style={{ gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-sm btn-soft"
                          onClick={() => openPlanner(plan)}
                        >
                          <Edit3 size={14} /> Planificar
                        </button>
                        {plan.updatedAt && (
                          <button
                            type="button"
                            className="btn btn-sm btn-icon btn-danger"
                            aria-label="Eliminar evento"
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
                    )}
                  </div>

                  <LeadReplacements service={plan} />

                  {/* Setlist Items */}
                  {plan.items.length === 0 ? (
                    <p className="muted" style={{ margin: '4px 0', fontSize: '0.86rem' }}>
                      Sin setlist cargada aún.
                    </p>
                  ) : (
                    <div className="setlist-spine">
                      {plan.items.map((item, idx) => {
                        const song = songMap.get(item.songId);
                        if (!song) return null;
                        return (
                          <button
                            key={`${item.songId}-${idx}`}
                            type="button"
                            className="spine-row"
                            onClick={() =>
                              onOpenSong(
                                song,
                                item.key,
                                {
                                  serviceId: plan.id,
                                  items: plan.items,
                                  index: idx,
                                },
                                true
                              )
                            }
                          >
                            <span className="spine-num">{idx + 1}</span>
                            <div className="list-row-main">
                              <div className="list-row-title">{song.title}</div>
                              <div className="list-row-sub">
                                {song.artist} · {song.tempo === 'rapida' ? 'Rápida' : 'Lenta'}
                              </div>
                              {item.leadVocal && (
                                <span className="pill lead-pill">
                                  <Mic2 size={14} aria-label="Voz principal" /> {item.leadVocal}
                                </span>
                              )}
                            </div>
                            <span className="key-badge">{item.key}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Collapsible Crew Confirmation */}
                  {assignedRoles.length > 0 && (
                    <div className="surface-tinted stack-sm" style={{ padding: '10px 12px' }}>
                      <button
                        type="button"
                        className="row-between"
                        style={{
                          width: '100%',
                          background: 'none',
                          border: 'none',
                          color: 'inherit',
                          font: 'inherit',
                          padding: 0,
                          cursor: 'pointer',
                        }}
                        onClick={() =>
                          setExpandedCrew((prev) => ({ ...prev, [plan.id]: !prev[plan.id] }))
                        }
                      >
                        <span className="row-wrap" style={{ fontSize: '0.84rem', fontWeight: 600 }}>
                          <Users size={15} className="muted" />
                          Servidores ({confirmedCount}/{assignedRoles.length} confirmados)
                        </span>
                        {crewOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                      </button>

                      {crewOpen && (
                        <div className="row-wrap" style={{ gap: 6, paddingTop: 4 }}>
                          {assignedRoles.map((role) => {
                            const person = plan.crew[role];
                            const status = plan.crewConfirmations?.[role] || 'pending';
                            const nextStatus =
                              status === 'pending'
                                ? 'confirmed'
                                : status === 'confirmed'
                                  ? 'declined'
                                  : 'pending';
                            return (
                              <button
                                key={role}
                                type="button"
                                className={`btn btn-sm ${
                                  status === 'confirmed'
                                    ? 'btn-ok'
                                    : status === 'declined'
                                      ? 'btn-danger'
                                      : ''
                                }`}
                                disabled={!plan.updatedAt}
                                onClick={() => toggleCrewConfirmation(plan.id, role, nextStatus)}
                              >
                                {role}: {person}{' '}
                                {status === 'confirmed' ? '✓' : status === 'declined' ? '✕' : ''}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {crewOpen &&
                        isAdmin &&
                        plan.updatedAt &&
                        assignedRoles.some(
                          (r) => (plan.crewConfirmations?.[r] || 'pending') === 'pending'
                        ) && (
                          <button
                            type="button"
                            className="btn btn-sm btn-soft no-print"
                            onClick={() => void nudgeUnconfirmedCrew(plan.id)}
                          >
                            <Bell size={14} /> Recordar a pendientes
                          </button>
                        )}
                    </div>
                  )}

                  {/* Compact Footer Actions */}
                  {plan.items.length > 0 && (
                    <div className="row-wrap no-print" style={{ paddingTop: 2 }}>
                      <button
                        type="button"
                        className="btn btn-sm btn-ok"
                        onClick={() => {
                          const msg = buildWhatsAppSetlistMessage(plan, songs, activeGroup?.name);
                          openWhatsAppWithMessage(msg);
                        }}
                      >
                        <MessageCircle size={14} /> WhatsApp
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-tinted"
                        onClick={async () => {
                          const msg = buildWhatsAppSetlistMessage(plan, songs, activeGroup?.name);
                          const ok = await copyTextToClipboard(msg);
                          showToast(ok ? 'Mensaje copiado' : 'Error al copiar', ok ? 'ok' : 'err');
                        }}
                      >
                        <Copy size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-tinted"
                        onClick={() =>
                          setExpandedChords((prev) => ({ ...prev, [plan.id]: !prev[plan.id] }))
                        }
                      >
                        {chordsOpen ? 'Ocultar letras' : 'Letras'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-tinted"
                        onClick={() => window.print()}
                      >
                        <Printer size={14} /> PDF
                      </button>
                      {isAdmin && (
                        <button
                          type="button"
                          className="btn btn-sm btn-tinted"
                          title="Sumar +1 al historial de uso"
                          onClick={() => recordServicePlayed(plan.id)}
                        >
                          <CheckCircle2 size={14} /> Tocado
                        </button>
                      )}
                    </div>
                  )}

                  {chordsOpen && plan.items.length > 0 && (
                    <div className="stack-sm">
                      {plan.items.map((item, idx) => {
                        const song = songMap.get(item.songId);
                        if (!song) return null;
                        const diff = getSemitoneDiff(song.originalKey, item.key);
                        const parsed = parseAndTransposeLyrics(song.lyricsChords, diff, item.key);
                        return (
                          <div key={`exp-${item.songId}-${idx}`} className="print-song-page stack-sm">
                            <hr className="divider no-print" />
                            <div className="row-between">
                              <strong>
                                {idx + 1}. {song.title}
                              </strong>
                              <span className="key-badge">
                                {item.leadVocal ? `${item.leadVocal} · ` : ''}
                                {item.key}
                              </span>
                            </div>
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

      {/* Contextual Leader FAB */}
      {isAdmin && (
        <button
          type="button"
          className="fab no-print"
          onClick={() => openCreateModal('event')}
          aria-label="Crear evento o servicio"
        >
          <Plus size={18} strokeWidth={2.2} />
          <span>Evento</span>
        </button>
      )}

      {/* Bottom Sheet: Create Service / Multi-Day Special Event */}
      <dialog ref={createDialogRef} aria-labelledby="create-evt-title">
        <div className="sheet-handle" />
        <form onSubmit={handleCreateSubmit} className="stack">
          <div className="row-between">
            <h2 id="create-evt-title">Nuevo servicio o evento</h2>
            <button
              type="button"
              className="btn btn-sm btn-icon btn-tinted"
              aria-label="Cerrar"
              onClick={() => createDialogRef.current?.close()}
            >
              <X size={16} />
            </button>
          </div>

          <div className="segmented">
            <button
              type="button"
              className={`segmented-btn ${newType === 'event' ? 'active' : ''}`}
              onClick={() => {
                setNewType('event');
                if (newTitle === 'Culto Dominical') setNewTitle('');
                setNewTime('19:30');
              }}
            >
              Evento Especial
            </button>
            <button
              type="button"
              className={`segmented-btn ${newType === 'sunday' ? 'active' : ''}`}
              onClick={() => {
                setNewType('sunday');
                if (!newTitle) setNewTitle('Culto Dominical');
                setNewTime('10:00');
              }}
            >
              Culto Dominical
            </button>
          </div>

          {newType === 'event' && (
            <div className="row-wrap" style={{ gap: 6 }}>
              {['Día de Pentecostés', 'Semana Santa', 'Congreso', 'Vigilia'].map((preset) => (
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
            <label htmlFor="ev-title">Nombre</label>
            <input
              id="ev-title"
              type="text"
              required
              placeholder="Ej. Semana Santa · Noches de Adoración"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
            />
          </div>

          <div className="grid-3">
            <div className="field">
              <label htmlFor="ev-start">Inicio</label>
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
                <label htmlFor="ev-end">Fin (varios días)</label>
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
              <label htmlFor="ev-time">Horario</label>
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
            <label className="row-wrap" style={{ cursor: 'pointer', fontSize: '0.88rem' }}>
              <input
                type="checkbox"
                checked={splitMultiDay}
                onChange={(e) => setSplitMultiDay(e.target.checked)}
                style={{ width: 20, height: 20, minHeight: 20 }}
              />
              <span>Crear 1 setlist independiente por día (Día 1, Día 2...)</span>
            </label>
          )}

          <label className="row-wrap" style={{ cursor: 'pointer', fontSize: '0.88rem' }}>
            <input
              type="checkbox"
              checked={autoNotify}
              onChange={(e) => setAutoNotify(e.target.checked)}
              style={{ width: 20, height: 20, minHeight: 20 }}
            />
            <span>Enviar notificación push automática 1 hora antes</span>
          </label>

          <div className="field">
            <label htmlFor="ev-notes">Notas (opcional)</label>
            <input
              id="ev-notes"
              type="text"
              placeholder="Ej. Prueba de sonido 1h antes"
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
            />
          </div>

          <button type="submit" className="btn btn-primary btn-block">
            Guardar en la agenda
          </button>
        </form>
      </dialog>

      {/* Bottom Sheet: Planificar Setlist & Servidores */}
      <dialog ref={plannerDialogRef} aria-labelledby="planner-title">
        <div className="sheet-handle" />
        {editingPlan && (
          <form onSubmit={handleSavePlan} className="stack">
            <div className="row-between">
              <h2 id="planner-title" style={{ textTransform: 'capitalize' }}>
                {formatSpanishDate(editingPlan.date)}
              </h2>
              <button
                type="button"
                className="btn btn-sm btn-icon btn-tinted"
                aria-label="Cerrar"
                onClick={() => plannerDialogRef.current?.close()}
              >
                <X size={16} />
              </button>
            </div>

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
              <label htmlFor="pl-notes">Notas / Horario de ensayo</label>
              <input
                id="pl-notes"
                type="text"
                placeholder="Ej. Ensayo sábado 18:30 hs"
                value={editingPlan.notes || ''}
                onChange={(e) => setEditingPlan({ ...editingPlan, notes: e.target.value })}
              />
            </div>

            <label className="row-wrap" style={{ cursor: 'pointer', fontSize: '0.86rem' }}>
              <input
                type="checkbox"
                checked={editingPlan.autoNotifyEnabled !== false}
                onChange={(e) =>
                  setEditingPlan({ ...editingPlan, autoNotifyEnabled: e.target.checked })
                }
                style={{ width: 18, height: 18, minHeight: 18 }}
              />
              <span>Push automático 1 hora antes ({editingPlan.time || '10:00'} hs)</span>
            </label>

            <label className="row-wrap" style={{ cursor: 'pointer', fontSize: '0.86rem' }}>
              <input
                type="checkbox"
                checked={notifySetlist}
                onChange={(e) => setNotifySetlist(e.target.checked)}
                style={{ width: 18, height: 18, minHeight: 18 }}
              />
              <span>Avisar al equipo que la setlist fue publicada o actualizada</span>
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
                      <div key={`${item.songId}-${idx}`} className="list-row" style={{ flexWrap: 'wrap' }}>
                        <div className="list-row-main" style={{ flex: '1 1 100%' }}>
                          <div className="list-row-title">
                            {idx + 1}. {song?.title || 'Canción'}
                          </div>
                        </div>
                        <div className="list-row-end" style={{ flex: '1 1 100%', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                          <select
                            aria-label={`Voz principal de ${song?.title || 'la canción'}`}
                            value={item.leadVocal || ''}
                            onChange={(e) => {
                              const next = [...editingPlan.items];
                              next[idx] = withLeadVocal(item, song, e.target.value);
                              setEditingPlan({ ...editingPlan, items: next });
                            }}
                            style={{ minHeight: 36, padding: '4px 12px', flex: '1 1 160px' }}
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
                            style={{ width: 78, minHeight: 36, padding: '4px 8px' }}
                          >
                            {MUSICAL_KEYS.map((k) => (
                              <option key={k} value={k}>
                                {k}
                              </option>
                            ))}
                          </select>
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
                  <p className="muted" style={{ margin: 0, fontSize: '0.86rem' }}>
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
              <strong>Servidores</strong>
              <div className="grid-2">
                {CREW_ROLES.map((role) => (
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
                  </div>
                ))}
              </div>
            </div>

            <div className="grid-2">
              <button
                type="button"
                className="btn btn-ok"
                onClick={async () => {
                  if (!editingPlan) return;
                  await saveServicePlan(editingPlan, { notifySetlist });
                  const msg = buildWhatsAppSetlistMessage(editingPlan, songs, activeGroup?.name);
                  openWhatsAppWithMessage(msg);
                  plannerDialogRef.current?.close();
                }}
              >
                <MessageCircle size={16} /> Guardar + WhatsApp
              </button>
              <button type="submit" className="btn btn-primary">
                Guardar cambios
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}
