import React, { useState } from 'react';
import {
  BookOpen,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  Lightbulb,
  MessageCircle,
  Music,
  Printer,
  Sparkles,
  Users,
  X,
  Mic2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { daysUntilDate, formatSpanishDate } from '../lib/dates';
import { getSemitoneDiff, parseAndTransposeLyrics } from '../lib/chords';
import {
  buildWhatsAppRehearsalMessage,
  buildWhatsAppSetlistMessage,
  copyTextToClipboard,
  openWhatsAppWithMessage,
} from '../lib/whatsapp';
import { CREW_ROLES, WEEKDAY_NAMES, type RehearsalSong, type Song } from '../types';
import type { StageQueueContext } from './SongDetail';
import { ChordSheet } from './ChordSheet';
import { LeadReplacements } from './LeadReplacements';

interface MusicianHomeProps {
  onOpenSong: (
    song: Song,
    overrideKey?: string,
    queue?: StageQueueContext | null,
    stageMode?: boolean
  ) => void;
  onGoProposals: () => void;
  onGoSchedule: () => void;
  onGoMore: () => void;
}

export function MusicianHome({
  onOpenSong,
  onGoProposals,
  onGoSchedule,
  onGoMore,
}: MusicianHomeProps) {
  const {
    currentUser,
    users,
    activeGroup,
    activeGroupId,
    nextSundayISO,
    services,
    songs,
    proposals,
    rehearsalConfig,
    nextRehearsal,
    rehearsalSongs,
    songEdits,
    churchSettings,
    toggleCrewConfirmation,
    toggleRehearsalSongStudied,
    setRehearsalAttendance,
    seedInitialChurchData,
    showToast,
  } = useApp();

  const [showPrintChords, setShowPrintChords] = useState(false);
  const [showAllCrew, setShowAllCrew] = useState(false);
  const [showRehearsalCrew, setShowRehearsalCrew] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'superadmin';

  const todayISO = new Date().toISOString().slice(0, 10);
  const upcomingGroupServices = services
    .filter((s) => s.groupId === activeGroupId && s.date >= todayISO)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time || '10:00').localeCompare(b.time || '10:00'));

  const nextService =
    upcomingGroupServices[0] ||
    services.find((s) => s.groupId === activeGroupId && s.date === nextSundayISO);

  const displayDate = nextService?.date || nextSundayISO;
  const daysLeft = daysUntilDate(displayDate);
  const upcomingEvents = upcomingGroupServices.filter(
    (s) => s.type === 'event' && s.id !== nextService?.id
  );

  const pendingProposalsCount = proposals.filter(
    (p) => p.groupId === activeGroupId && p.status === 'pending'
  ).length;
  const pendingEditsCount = songEdits.filter(
    (e) => (!activeGroupId || e.groupId === activeGroupId) && e.status === 'pending'
  ).length;
  const pendingTeamItemsCount = pendingProposalsCount + pendingEditsCount;
  const pendingUsersCount = isAdmin ? users.filter((u) => u.status === 'pending').length : 0;

  // Active rehearsal attendance for nextRehearsal.date
  const activeRehearsalAttendance =
    rehearsalConfig.attendanceDate === nextRehearsal.date
      ? rehearsalConfig.attendance || {}
      : {};
  const myRehearsalStatus = currentUser
    ? activeRehearsalAttendance[currentUser.uid]?.status
    : undefined;
  const rehearsalAttendees = Object.entries(activeRehearsalAttendance);
  const rehGoingCount = rehearsalAttendees.filter(([, a]) => a.status === 'going').length;
  const rehLateCount = rehearsalAttendees.filter(([, a]) => a.status === 'late').length;
  const rehCantCount = rehearsalAttendees.filter(([, a]) => a.status === 'cant').length;

  const activeStudyNewSongs = rehearsalSongs.filter(
    (rs) =>
      (!activeGroupId || rs.groupId === activeGroupId) &&
      rs.status === 'studying' &&
      rs.kind === 'new_song'
  );
  const activePracticeSongs = rehearsalSongs.filter(
    (rs) =>
      (!activeGroupId || rs.groupId === activeGroupId) &&
      rs.status === 'studying' &&
      rs.kind === 'repertoire_practice'
  );
  const rehearsalDaysLeft = daysUntilDate(nextRehearsal.date);

  const openRehearsalDraftInAtril = (rs: RehearsalSong) => {
    if (rs.songId) {
      const repoSong = songs.find((s) => s.id === rs.songId);
      if (repoSong) {
        onOpenSong(repoSong, rs.suggestedKey, null, true);
        return;
      }
    }
    const draftAsSong: Song = {
      id: rs.id,
      groupId: rs.groupId,
      title: rs.title,
      artist: rs.artist,
      originalKey: rs.suggestedKey,
      tempo: rs.tempo,
      bpm: rs.bpm,
      youtubeUrl: rs.youtubeUrl,
      rehearsalNotes: rs.rehearsalNotes || rs.note,
      lyricsChords: rs.lyricsChords,
      timesPlayed: 0,
      createdBy: rs.proposedByUid,
      updatedAt: rs.updatedAt,
    };
    onOpenSong(draftAsSong, rs.suggestedKey, null, true);
  };

  const songMap = new Map(songs.map((s) => [s.id, s]));

  // Detect personal role assignment for the logged-in musician or leader
  const assignedRoles = CREW_ROLES.filter((r) => {
    const person = nextService?.crew?.[r];
    return Boolean(person && person !== '—' && person.trim().length > 0);
  });

  const myAssignedRole = assignedRoles.find((r) => {
    const person = (nextService?.crew?.[r] || '').toLowerCase();
    const myName = (currentUser?.displayName || '').toLowerCase().split(' ')[0];
    return (
      (myName && person.includes(myName)) ||
      (currentUser?.instrument && currentUser.instrument.toLowerCase() === r.toLowerCase())
    );
  });

  const confirmedCount = assignedRoles.filter(
    (r) => nextService?.crewConfirmations?.[r] === 'confirmed'
  ).length;
  const declinedCount = assignedRoles.filter(
    (r) => nextService?.crewConfirmations?.[r] === 'declined'
  ).length;

  return (
    <div className="stack">
      {/* Print-only Cover */}
      <div className="print-only" style={{ textAlign: 'center', marginBottom: 12 }}>
        <strong style={{ fontSize: '1.25rem' }}>{churchSettings.churchName}</strong>
        <div className="muted">
          {activeGroup?.name || 'Alabanza'} · {formatSpanishDate(displayDate)} ·{' '}
          {nextService?.time || '10:00'} hs
        </div>
      </div>

      {/* Empty Database Quick Seed Banner for Leader */}
      {isAdmin && songs.length === 0 && (
        <div className="surface-panel stack-sm">
          <div style={{ fontWeight: 700 }}>Comienza en un toque</div>
          <p className="muted" style={{ margin: 0, fontSize: '0.88rem' }}>
            Tu base de datos está vacía. Carga un repertorio inicial con canciones rápidas y lentas + el próximo domingo de ejemplo.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            disabled={seeding}
            onClick={async () => {
              setSeeding(true);
              try {
                await seedInitialChurchData();
              } finally {
                setSeeding(false);
              }
            }}
          >
            <Sparkles size={16} /> {seeding ? 'Cargando...' : 'Cargar repertorio inicial'}
          </button>
        </div>
      )}

      {/* Heading (No Eyebrow Kicker per Impeccable) */}
      <div className="stack-sm" style={{ gap: 4 }}>
        <div className="row-between" style={{ alignItems: 'baseline' }}>
          <h1 style={{ textTransform: 'capitalize' }}>{formatSpanishDate(displayDate)}</h1>
          <span style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--accent)' }}>
            {nextService?.time || '10:00'} hs ·{' '}
            {daysLeft === 0 ? 'Hoy' : daysLeft === 1 ? 'Mañana' : `En ${daysLeft} días`}
          </span>
        </div>
        <p className="muted" style={{ margin: 0, fontSize: '0.88rem' }}>
          {nextService?.title || `Culto Dominical · ${churchSettings.churchName}`}
          {nextService?.autoNotifyEnabled !== false ? ' · Push 1h antes activo' : ''}
        </p>
        {nextService?.notes && (
          <p style={{ margin: '4px 0 0', fontSize: '0.86rem', color: 'var(--text)' }}>
            {nextService.notes}
          </p>
        )}
      </div>

      {/* Leader Quick Operational Strip (only for Admin / Superadmin) */}
      {isAdmin && (
        <div className="list-group no-print">
          <button type="button" className="list-row" onClick={onGoSchedule}>
            <div className="list-row-main">
              <div className="list-row-title">Planificar setlist y servidores</div>
              <div className="list-row-sub">
                {confirmedCount} confirmados
                {declinedCount > 0 ? ` · ${declinedCount} no pueden` : ''} ·{' '}
                {nextService?.items.length || 0} canciones
              </div>
            </div>
            <div className="list-row-end">
              <Edit3 size={16} color="var(--accent)" />
              <ChevronRight size={16} className="muted" />
            </div>
          </button>

          {(pendingUsersCount > 0 || pendingTeamItemsCount > 0) && (
            <button
              type="button"
              className="list-row"
              onClick={pendingUsersCount > 0 ? onGoMore : onGoProposals}
            >
              <div className="list-row-main">
                <div className="list-row-title">Pendientes del líder</div>
                <div className="list-row-sub">
                  {pendingUsersCount > 0 ? `${pendingUsersCount} solicitud(es) de acceso` : ''}
                  {pendingUsersCount > 0 && pendingTeamItemsCount > 0 ? ' · ' : ''}
                  {pendingProposalsCount > 0 ? `${pendingProposalsCount} propuesta(s) domingo` : ''}
                  {pendingProposalsCount > 0 && pendingEditsCount > 0 ? ' · ' : ''}
                  {pendingEditsCount > 0 ? `${pendingEditsCount} arreglo(s) de canción` : ''}
                </div>
              </div>
              <ChevronRight size={16} className="muted" />
            </button>
          )}
        </div>
      )}

      {/* Single Primary Thumb Action: Abrir Atril */}
      {nextService && nextService.items.length > 0 ? (
        <button
          type="button"
          className="btn btn-primary btn-block no-print"
          style={{ minHeight: 52, fontSize: '0.96rem' }}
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
          <BookOpen size={18} strokeWidth={2} />
          {isAdmin
            ? `Abrir Atril / Dirigir (${nextService.items.length})`
            : `Abrir Atril en Escenario (${nextService.items.length})`}
        </button>
      ) : (
        <div className="surface-panel stack-sm" style={{ textAlign: 'center', padding: 24 }}>
          <Music size={26} className="muted" style={{ marginInline: 'auto' }} />
          <p className="muted" style={{ margin: 0, fontSize: '0.9rem' }}>
            Aún no hay canciones asignadas para este servicio.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            style={{ alignSelf: 'center' }}
            onClick={isAdmin ? onGoSchedule : onGoProposals}
          >
            {isAdmin ? 'Armar setlist en Agenda' : 'Proponer canción al líder'}
          </button>
        </div>
      )}

      {nextService && <LeadReplacements service={nextService} />}

      {/* Signature Move: Setlist Program Spine */}
      {nextService && nextService.items.length > 0 && (
        <section className="surface-panel" style={{ padding: '8px 14px' }}>
          <div className="setlist-spine">
            {nextService.items.map((item, idx) => {
              const song = songMap.get(item.songId);
              if (!song) return null;
              return (
                <div
                  key={`${item.songId}-${idx}`}
                  className="spine-row"
                  role="button"
                  tabIndex={0}
                  onClick={() =>
                    onOpenSong(
                      song,
                      item.key,
                      {
                        serviceId: nextService.id,
                        items: nextService.items,
                        index: idx,
                      },
                      true
                    )
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenSong(
                        song,
                        item.key,
                        { serviceId: nextService.id, items: nextService.items, index: idx },
                        true
                      );
                    }
                  }}
                >
                  <span className="spine-num">{idx + 1}</span>
                  <div className="list-row-main">
                    <div className="list-row-title">{song.title}</div>
                    <div className="list-row-sub">
                      {song.artist} · {song.tempo === 'rapida' ? 'Rápida' : 'Lenta'}
                      {item.notes ? ` · ${item.notes}` : ''}
                    </div>
                    {item.leadVocal && (
                      <span className="pill lead-pill">
                        <Mic2 size={14} aria-label="Voz principal" /> {item.leadVocal}
                      </span>
                    )}
                  </div>
                  <div className="list-row-end">
                    {song.youtubeUrl && (
                      <a
                        href={song.youtubeUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="icon-circle-btn no-print"
                        style={{ width: 34, height: 34 }}
                        aria-label={`Escuchar ${song.title}`}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <ExternalLink size={14} />
                      </a>
                    )}
                    <span className="key-badge">{item.key}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Personal Role Confirmation + Expandable Full Crew List */}
      {nextService && assignedRoles.length > 0 && (
        <section className="list-group">
          {myAssignedRole && (
            <div className="list-row">
              <div className="list-row-main">
                <div className="list-row-sub">Tu servicio asignado</div>
                <div className="list-row-title">
                  {myAssignedRole} · {nextService.crew[myAssignedRole]}
                </div>
              </div>
              <div className="list-row-end no-print">
                <button
                  type="button"
                  className={`btn btn-sm ${
                    nextService.crewConfirmations?.[myAssignedRole] === 'confirmed'
                      ? 'btn-ok'
                      : 'btn-tinted'
                  }`}
                  onClick={() => toggleCrewConfirmation(nextService.id, myAssignedRole, 'confirmed')}
                >
                  <Check size={14} /> Confirmo
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${
                    nextService.crewConfirmations?.[myAssignedRole] === 'declined'
                      ? 'btn-danger'
                      : 'btn-tinted'
                  }`}
                  onClick={() => toggleCrewConfirmation(nextService.id, myAssignedRole, 'declined')}
                >
                  <X size={14} /> No puedo
                </button>
              </div>
            </div>
          )}

          <button
            type="button"
            className="list-row no-print"
            onClick={() => setShowAllCrew((v) => !v)}
          >
            <div className="row-wrap">
              <Users size={16} className="muted" />
              <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>
                Equipo del domingo ({confirmedCount}/{assignedRoles.length} confirmados)
              </span>
            </div>
            {showAllCrew ? <ChevronUp size={16} className="muted" /> : <ChevronDown size={16} className="muted" />}
          </button>

          {showAllCrew &&
            assignedRoles.map((role) => {
              const person = nextService.crew[role];
              const status = nextService.crewConfirmations?.[role] || 'pending';
              const nextStatus =
                status === 'pending' ? 'confirmed' : status === 'confirmed' ? 'declined' : 'pending';
              return (
                <button
                  key={role}
                  type="button"
                  className="list-row"
                  onClick={() => toggleCrewConfirmation(nextService.id, role, nextStatus)}
                >
                  <div className="list-row-main">
                    <div className="list-row-title">{person}</div>
                    <div className="list-row-sub">{role}</div>
                  </div>
                  <span
                    className={`pill ${
                      status === 'confirmed'
                        ? 'pill-ok'
                        : status === 'declined'
                          ? 'pill-danger'
                          : ''
                    }`}
                  >
                    {status === 'confirmed'
                      ? 'Confirmado'
                      : status === 'declined'
                        ? 'No puede'
                        : 'Tocar para confirmar'}
                  </span>
                </button>
              );
            })}
        </section>
      )}

      {/* Compact Secondary Actions Row */}
      <div className="row-wrap no-print">
        {nextService && (
          <>
            <button
              type="button"
              className="btn btn-sm btn-ok"
              style={{ flex: 1 }}
              onClick={() => {
                const msg = buildWhatsAppSetlistMessage(nextService, songs, activeGroup?.name);
                openWhatsAppWithMessage(msg);
              }}
            >
              <MessageCircle size={15} /> WhatsApp
            </button>
            <button
              type="button"
              className="btn btn-sm btn-tinted"
              onClick={async () => {
                const msg = buildWhatsAppSetlistMessage(nextService, songs, activeGroup?.name);
                const ok = await copyTextToClipboard(msg);
                showToast(ok ? 'Mensaje copiado' : 'No se pudo copiar', ok ? 'ok' : 'err');
              }}
            >
              <Copy size={14} /> Copiar
            </button>
          </>
        )}
        <button
          type="button"
          className="btn btn-sm btn-tinted"
          onClick={() => {
            setShowPrintChords(true);
            setTimeout(() => window.print(), 80);
          }}
        >
          <Printer size={14} /> PDF
        </button>
        <button type="button" className="btn btn-sm btn-tinted" onClick={onGoProposals}>
          <Lightbulb size={14} /> Proponer
        </button>
      </div>

      {/* Study Before Rehearsal Block (Visible on Hoy to ALL Musicians + Leader!) */}
      <section className="surface-panel stack-sm no-print">
        <div className="row-between" style={{ alignItems: 'flex-start' }}>
          <div>
            <h2 style={{ fontSize: '1.08rem', textTransform: 'capitalize' }}>
              Ensayo · {formatSpanishDate(nextRehearsal.date)} · {nextRehearsal.time} hs
            </h2>
            <div className="muted" style={{ fontSize: '0.82rem', marginTop: 2 }}>
              {nextRehearsal.isOverridden
                ? `Cambio por única vez${
                    nextRehearsal.overrideReason ? ` (${nextRehearsal.overrideReason})` : ''
                  } · Fijo: ${WEEKDAY_NAMES[rehearsalConfig.weekday]}s`
                : `Día fijo: todos los ${WEEKDAY_NAMES[rehearsalConfig.weekday]}s · ${
                    rehearsalDaysLeft === 0
                      ? 'Hoy'
                      : rehearsalDaysLeft === 1
                        ? 'Mañana'
                        : `En ${rehearsalDaysLeft} días`
                  } · Push 2h antes`}
            </div>
          </div>

          <div className="row-wrap" style={{ gap: 6 }}>
            <button
              type="button"
              className="btn btn-sm btn-ok"
              title="Enviar recordatorio de ensayo por WhatsApp"
              onClick={() => {
                const msg = buildWhatsAppRehearsalMessage(
                  nextRehearsal.date,
                  nextRehearsal.time,
                  [...activeStudyNewSongs, ...activePracticeSongs],
                  activeGroup?.name,
                  rehearsalConfig.notes
                );
                openWhatsAppWithMessage(msg);
              }}
            >
              <MessageCircle size={14} /> Aviso ensayo
            </button>
            <button type="button" className="btn btn-sm btn-tinted" onClick={onGoProposals}>
              {isAdmin ? 'Gestionar' : 'Ver ensayo'}
            </button>
          </div>
        </div>

        {/* Rehearsal Attendance RSVP Row */}
        <div
          className="stack-sm"
          style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}
        >
          <div className="row-between" style={{ gap: 8 }}>
            <span style={{ fontSize: '0.84rem', fontWeight: 600 }}>Tu asistencia al ensayo</span>
            <div className="row-wrap" style={{ gap: 6 }}>
              <button
                type="button"
                className={`btn btn-sm ${myRehearsalStatus === 'going' ? 'btn-ok' : 'btn-tinted'}`}
                onClick={() => setRehearsalAttendance('going')}
              >
                <Check size={14} /> Voy
              </button>
              <button
                type="button"
                className={`btn btn-sm ${myRehearsalStatus === 'late' ? 'btn-soft' : 'btn-tinted'}`}
                onClick={() => setRehearsalAttendance('late')}
              >
                <Clock size={14} /> Llego tarde
              </button>
              <button
                type="button"
                className={`btn btn-sm ${myRehearsalStatus === 'cant' ? 'btn-danger' : 'btn-tinted'}`}
                onClick={() => setRehearsalAttendance('cant')}
              >
                <X size={14} /> No puedo
              </button>
            </div>
          </div>

          {rehearsalAttendees.length > 0 && (
            <div>
              <button
                type="button"
                className="btn btn-sm btn-tinted"
                style={{ width: '100%', justifyContent: 'space-between' }}
                onClick={() => setShowRehearsalCrew((v) => !v)}
              >
                <span style={{ fontSize: '0.8rem' }}>
                  Confirmados ensayo: {rehGoingCount} van
                  {rehLateCount > 0 ? ` · ${rehLateCount} tarde` : ''}
                  {rehCantCount > 0 ? ` · ${rehCantCount} no pueden` : ''}
                </span>
                {showRehearsalCrew ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              </button>

              {showRehearsalCrew && (
                <div className="row-wrap" style={{ gap: 6, marginTop: 8 }}>
                  {rehearsalAttendees.map(([uid, att]) => (
                    <span
                      key={uid}
                      className={`pill ${
                        att.status === 'going'
                          ? 'pill-ok'
                          : att.status === 'late'
                            ? 'pill-warn'
                            : 'pill-danger'
                      }`}
                    >
                      {att.name}
                      {att.instrument ? ` (${att.instrument})` : ''} ·{' '}
                      {att.status === 'going'
                        ? 'Va'
                        : att.status === 'late'
                          ? 'Tarde'
                          : 'No puede'}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {activeStudyNewSongs.length > 0 ? (
          <div
            className="stack-sm"
            style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}
          >
            <div className="row-between">
              <strong style={{ fontSize: '0.88rem', color: 'var(--accent)' }}>
                Canciones nuevas para estudiar en casa ({activeStudyNewSongs.length})
              </strong>
              <span className="muted" style={{ fontSize: '0.76rem' }}>
                Marca cuando la estudies
              </span>
            </div>

            <div className="list-group">
              {activeStudyNewSongs.map((rs) => {
                const studiedByMe = Boolean(
                  currentUser && rs.studiedByUids?.includes(currentUser.uid)
                );
                const studiedCount = rs.studiedByUids?.length || 0;
                return (
                  <div
                    key={rs.id}
                    className="list-row clickable"
                    role="button"
                    tabIndex={0}
                    onClick={() => openRehearsalDraftInAtril(rs)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openRehearsalDraftInAtril(rs);
                      }
                    }}
                  >
                    <div className="list-row-main">
                      <div className="list-row-title">
                        {rs.title}{' '}
                        {rs.postponedCount > 0 && (
                          <span className="pill pill-warn">Repaso #{rs.postponedCount + 1}</span>
                        )}
                      </div>
                      <div className="list-row-sub">
                        {rs.artist} · {rs.tempo === 'rapida' ? 'Rápida' : 'Lenta'}
                        {studiedCount > 0 ? ` · ${studiedCount} lista(s)` : ''}
                        {rs.note ? ` · ${rs.note}` : ''}
                      </div>
                    </div>
                    <div className="list-row-end">
                      <button
                        type="button"
                        className={`btn btn-sm ${studiedByMe ? 'btn-ok' : 'btn-tinted'}`}
                        title="Marcar que ya la estudiaste en casa"
                        onClick={(e) => {
                          e.stopPropagation();
                          void toggleRehearsalSongStudied(rs.id);
                        }}
                      >
                        <Check size={13} />
                        <span>{studiedByMe ? 'Estudiada' : 'Ya la estudié'}</span>
                      </button>
                      {rs.youtubeUrl && (
                        <a
                          href={rs.youtubeUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="icon-circle-btn"
                          style={{ width: 34, height: 34 }}
                          aria-label={`Escuchar ${rs.title}`}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <ExternalLink size={14} />
                        </a>
                      )}
                      <span className="key-badge">{rs.suggestedKey}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="muted" style={{ fontSize: '0.84rem' }}>
            Sin canciones nuevas pendientes de estudio para este ensayo.
            {activePracticeSongs.length > 0
              ? ` (${activePracticeSongs.length} del repertorio para repasar)`
              : ''}
          </div>
        )}
      </section>

      {/* Upcoming Special Events Group */}
      {upcomingEvents.length > 0 && (
        <section className="stack-sm no-print">
          <h3>Próximos eventos especiales</h3>
          <div className="list-group">
            {upcomingEvents.slice(0, 3).map((ev) => (
              <button key={ev.id} type="button" className="list-row" onClick={onGoSchedule}>
                <div className="list-row-main">
                  <div className="list-row-title">{ev.title}</div>
                  <div className="list-row-sub" style={{ textTransform: 'capitalize' }}>
                    {formatSpanishDate(ev.date)} · {ev.time || '19:30'} hs · {ev.items.length} canciones
                  </div>
                </div>
                <div className="list-row-end">
                  <Calendar size={15} color="var(--accent)" />
                  <ChevronRight size={16} className="muted" />
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Printable full chord sheets */}
      {showPrintChords && nextService && nextService.items.length > 0 && (
        <div className="stack">
          <div className="row-between no-print">
            <h3>Vista previa de acordes del servicio</h3>
            <button
              type="button"
              className="btn btn-sm btn-tinted"
              onClick={() => setShowPrintChords(false)}
            >
              Ocultar vista previa
            </button>
          </div>
          {nextService.items.map((item, idx) => {
            const song = songMap.get(item.songId);
            if (!song) return null;
            const diff = getSemitoneDiff(song.originalKey, item.key);
            const parsed = parseAndTransposeLyrics(song.lyricsChords, diff, item.key);
            return (
              <div key={`chart-${item.songId}-${idx}`} className="surface-panel print-song-page stack-sm">
                <div className="row-between">
                  <strong>
                    {idx + 1}. {song.title} — <span className="muted">{song.artist}</span>
                  </strong>
                  <span className="key-badge">
                    {item.leadVocal ? `${item.leadVocal} · ` : ''}Tono {item.key}
                  </span>
                </div>
                {song.rehearsalNotes?.trim() && (
                  <div className="surface-tinted" style={{ fontSize: '0.86rem' }}>
                    <strong>Nota:</strong> {song.rehearsalNotes}
                  </div>
                )}
                <ChordSheet lines={parsed} fontSize={14} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
