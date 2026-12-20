import React, { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Edit3,
  ExternalLink,
  FileUp,
  Forward,
  GitPullRequest,
  MessageCircle,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  analyzeSong,
  cleanPastedChordSheet,
  getSemitoneDiff,
  parseAndTransposeLyrics,
  searchFreeLyricsApi,
  type ExternalLyricsResult,
} from '../lib/chords';
import { formatSpanishDate } from '../lib/dates';
import { buildWhatsAppRehearsalMessage, openWhatsAppWithMessage } from '../lib/whatsapp';
import {
  MUSICAL_KEYS,
  WEEKDAY_NAMES,
  type RehearsalSong,
  type Song,
  type SongTempo,
} from '../types';
import type { StageQueueContext } from './SongDetail';
import { ChordSheet } from './ChordSheet';

interface ProposalsViewProps {
  onOpenSong: (
    song: Song,
    overrideKey?: string,
    queue?: StageQueueContext | null,
    stageMode?: boolean
  ) => void;
}

export function ProposalsView({ onOpenSong }: ProposalsViewProps) {
  const {
    currentUser,
    users,
    activeGroup,
    activeGroupId,
    nextSundayISO,
    songs,
    proposals,
    rehearsalConfig,
    nextRehearsal,
    rehearsalSongs,
    songEdits,
    saveRehearsalConfig,
    proposeRehearsalSong,
    updateRehearsalSongDraft,
    toggleRehearsalSongVote,
    toggleRehearsalSongStudied,
    setRehearsalAttendance,
    promoteRehearsalSongToRepertoire,
    markRehearsalPracticeDone,
    postponeRehearsalSong,
    deleteRehearsalSong,
    createProposal,
    toggleProposalVote,
    approveProposal,
    rejectProposal,
    deleteProposal,
    proposeSongEdit,
    acceptSongEdit,
    rejectSongEdit,
    deleteSongEdit,
    showToast,
  } = useApp();

  const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'superadmin';
  const [viewMode, setViewMode] = useState<'rehearsal' | 'sunday' | 'edits'>('rehearsal');
  const [expandedEditId, setExpandedEditId] = useState<string | null>(null);
  const [alsoAddToSundayOnPromote, setAlsoAddToSundayOnPromote] = useState<boolean>(false);

  // Bottom Sheets
  const proposeSheetRef = useRef<HTMLDialogElement>(null);
  const configSheetRef = useRef<HTMLDialogElement>(null);
  const editDraftSheetRef = useRef<HTMLDialogElement>(null);

  // Proposal form state: 4 clear paths
  const [proposalTarget, setProposalTarget] = useState<
    'new_for_rehearsal' | 'repo_for_rehearsal' | 'repo_for_sunday' | 'song_edit'
  >('new_for_rehearsal');
  const [selectedSongId, setSelectedSongId] = useState<string>(songs[0]?.id || '');
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [suggestedKey, setSuggestedKey] = useState('G');
  const [tempo, setTempo] = useState<SongTempo>('lenta');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [draftChords, setDraftChords] = useState('');
  const [note, setNote] = useState('');
  const [editRehearsalNoteInput, setEditRehearsalNoteInput] = useState('');

  // Rehearsal Schedule Config form state
  const [cfgWeekday, setCfgWeekday] = useState<number>(rehearsalConfig.weekday);
  const [cfgTime, setCfgTime] = useState<string>(rehearsalConfig.time || '18:30');
  const [cfgNotes, setCfgNotes] = useState<string>(rehearsalConfig.notes || '');
  const [cfgAutoNotify, setCfgAutoNotify] = useState<boolean>(
    rehearsalConfig.autoNotifyEnabled !== false
  );
  const [useOverride, setUseOverride] = useState<boolean>(
    Boolean(rehearsalConfig.overrideNewDate)
  );
  const [ovDate, setOvDate] = useState<string>(
    rehearsalConfig.overrideNewDate || nextRehearsal.regularDate
  );
  const [ovTime, setOvTime] = useState<string>(
    rehearsalConfig.overrideNewTime || rehearsalConfig.time || '18:30'
  );
  const [ovReason, setOvReason] = useState<string>(rehearsalConfig.overrideReason || '');

  // Edit New-Song Draft state (for Leader before promoting to Repertorio)
  const [editingDraft, setEditingDraft] = useState<RehearsalSong | null>(null);
  const [apiQuery, setApiQuery] = useState('');
  const [lyricsResults, setLyricsResults] = useState<ExternalLyricsResult[]>([]);
  const [apiLoading, setApiLoading] = useState(false);

  const activeRehearsalItems = useMemo(
    () =>
      rehearsalSongs
        .filter((s) => (!activeGroupId || s.groupId === activeGroupId) && s.status === 'studying')
        .sort((a, b) => (b.votes?.length || 0) - (a.votes?.length || 0)),
    [rehearsalSongs, activeGroupId]
  );

  const newStudySongs = activeRehearsalItems.filter((s) => s.kind === 'new_song');
  const repoPracticeSongs = activeRehearsalItems.filter((s) => s.kind === 'repertoire_practice');

  const sundayProposals = useMemo(
    () =>
      proposals
        .filter((p) => !activeGroupId || p.groupId === activeGroupId)
        .sort((a, b) => {
          if (a.status === 'pending' && b.status !== 'pending') return -1;
          if (a.status !== 'pending' && b.status === 'pending') return 1;
          return (b.votes?.length || 0) - (a.votes?.length || 0);
        }),
    [proposals, activeGroupId]
  );

  const groupSongEdits = useMemo(
    () =>
      songEdits
        .filter((e) => !activeGroupId || e.groupId === activeGroupId)
        .sort((a, b) => {
          if (a.status === 'pending' && b.status !== 'pending') return -1;
          if (a.status !== 'pending' && b.status === 'pending') return 1;
          return b.createdAt.localeCompare(a.createdAt);
        }),
    [songEdits, activeGroupId]
  );

  const pendingSongEditsCount = groupSongEdits.filter((e) => e.status === 'pending').length;
  const userMap = useMemo(() => new Map(users.map((u) => [u.uid, u])), [users]);

  const activeAttendance =
    rehearsalConfig.attendanceDate === nextRehearsal.date
      ? rehearsalConfig.attendance || {}
      : {};
  const myAttendanceStatus = currentUser ? activeAttendance[currentUser.uid]?.status : undefined;
  const attendanceEntries = Object.entries(activeAttendance);

  const openDraftInAtril = (rs: RehearsalSong) => {
    if (rs.songId) {
      const repoSong = songs.find((s) => s.id === rs.songId);
      if (repoSong) {
        onOpenSong(repoSong, rs.suggestedKey, null, true);
        return;
      }
    }
    const virtualSong: Song = {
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
    onOpenSong(virtualSong, rs.suggestedKey, null, true);
  };

  const openConfigSheet = () => {
    setCfgWeekday(rehearsalConfig.weekday);
    setCfgTime(rehearsalConfig.time || '18:30');
    setCfgNotes(rehearsalConfig.notes || '');
    setCfgAutoNotify(rehearsalConfig.autoNotifyEnabled !== false);
    setUseOverride(Boolean(rehearsalConfig.overrideNewDate && nextRehearsal.isOverridden));
    setOvDate(rehearsalConfig.overrideNewDate || nextRehearsal.regularDate);
    setOvTime(rehearsalConfig.overrideNewTime || rehearsalConfig.time || '18:30');
    setOvReason(rehearsalConfig.overrideReason || '');
    configSheetRef.current?.showModal();
  };

  const openEditDraft = (rs: RehearsalSong) => {
    setEditingDraft({ ...rs });
    setAlsoAddToSundayOnPromote(false);
    setApiQuery(`${rs.title} ${rs.artist}`.trim());
    setLyricsResults([]);
    editDraftSheetRef.current?.showModal();
  };

  const selectSongForEditForm = (songId: string) => {
    setSelectedSongId(songId);
    const found = songs.find((s) => s.id === songId);
    if (found) {
      setSuggestedKey(found.originalKey);
      setDraftChords(found.lyricsChords);
      setEditRehearsalNoteInput(found.rehearsalNotes || '');
    }
  };

  const handleProposeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (proposalTarget === 'new_for_rehearsal') {
      if (!title.trim()) return;
      const cleaned = draftChords.trim() ? cleanPastedChordSheet(draftChords).cleaned : '';
      await proposeRehearsalSong({
        kind: 'new_song',
        title,
        artist: artist || 'Desconocido',
        suggestedKey,
        tempo,
        youtubeUrl,
        lyricsChords: cleaned,
        note,
      });
      setViewMode('rehearsal');
    } else if (proposalTarget === 'repo_for_rehearsal') {
      const s = songs.find((item) => item.id === selectedSongId);
      if (!s) return;
      await proposeRehearsalSong({
        kind: 'repertoire_practice',
        songId: s.id,
        title: s.title,
        artist: s.artist,
        suggestedKey: suggestedKey || s.originalKey,
        tempo: s.tempo,
        bpm: s.bpm,
        youtubeUrl: s.youtubeUrl,
        lyricsChords: s.lyricsChords,
        note,
      });
      setViewMode('rehearsal');
    } else if (proposalTarget === 'song_edit') {
      const s = songs.find((item) => item.id === selectedSongId);
      if (!s || !note.trim()) return;
      await proposeSongEdit({
        songId: s.id,
        proposedKey: suggestedKey || s.originalKey,
        proposedRehearsalNotes: editRehearsalNoteInput,
        proposedLyricsChords: draftChords,
        summaryNote: note,
      });
      setViewMode('edits');
    } else {
      const s = songs.find((item) => item.id === selectedSongId);
      if (!s) return;
      await createProposal({
        songId: s.id,
        title: s.title,
        artist: s.artist,
        suggestedKey: suggestedKey || s.originalKey,
        tempo: s.tempo,
        youtubeUrl: s.youtubeUrl,
        note,
        targetServiceDate: nextSundayISO,
      });
      setViewMode('sunday');
    }
    setTitle('');
    setArtist('');
    setYoutubeUrl('');
    setDraftChords('');
    setNote('');
    setEditRehearsalNoteInput('');
    proposeSheetRef.current?.close();
  };

  const draftAnalysis = useMemo(
    () => analyzeSong(editingDraft?.lyricsChords || ''),
    [editingDraft?.lyricsChords]
  );

  return (
    <div className="stack">
      <h1>Ensayo y Propuestas</h1>

      <div className="segmented" role="tablist" aria-label="Tipo de propuestas">
        <button
          type="button"
          className={`segmented-btn ${viewMode === 'rehearsal' ? 'active' : ''}`}
          onClick={() => setViewMode('rehearsal')}
        >
          Ensayo ({activeRehearsalItems.length})
        </button>
        <button
          type="button"
          className={`segmented-btn ${viewMode === 'sunday' ? 'active' : ''}`}
          onClick={() => setViewMode('sunday')}
        >
          Domingo ({sundayProposals.filter((p) => p.status === 'pending').length})
        </button>
        <button
          type="button"
          className={`segmented-btn ${viewMode === 'edits' ? 'active' : ''}`}
          onClick={() => setViewMode('edits')}
        >
          Arreglos ({pendingSongEditsCount})
        </button>
      </div>

      {viewMode === 'rehearsal' ? (
        <div className="stack">
          {/* Weekly Rehearsal Schedule Panel */}
          <section className="surface-panel stack-sm">
            <div className="row-between" style={{ alignItems: 'flex-start' }}>
              <div>
                <h2 style={{ fontSize: '1.1rem', textTransform: 'capitalize' }}>
                  Próximo ensayo · {formatSpanishDate(nextRehearsal.date)} · {nextRehearsal.time} hs
                </h2>
                <div className="muted" style={{ fontSize: '0.82rem', marginTop: 3 }}>
                  Día fijo: todos los <strong>{WEEKDAY_NAMES[rehearsalConfig.weekday]}s</strong> a las{' '}
                  {rehearsalConfig.time} hs · Push automático 2h antes
                </div>
                {nextRehearsal.isOverridden && (
                  <div style={{ marginTop: 6 }}>
                    <span className="pill pill-warn">
                      Cambio por única vez
                      {nextRehearsal.overrideReason ? `: ${nextRehearsal.overrideReason}` : ''}
                    </span>
                  </div>
                )}
                {rehearsalConfig.notes && (
                  <p className="muted" style={{ margin: '6px 0 0', fontSize: '0.84rem' }}>
                    {rehearsalConfig.notes}
                  </p>
                )}
              </div>

              <div className="row-wrap">
                <button
                  type="button"
                  className="btn btn-sm btn-ok"
                  onClick={() => {
                    const msg = buildWhatsAppRehearsalMessage(
                      nextRehearsal.date,
                      nextRehearsal.time,
                      activeRehearsalItems,
                      activeGroup?.name,
                      rehearsalConfig.notes
                    );
                    openWhatsAppWithMessage(msg);
                  }}
                >
                  <MessageCircle size={14} /> WhatsApp
                </button>
                {isAdmin && (
                  <button type="button" className="btn btn-sm btn-soft" onClick={openConfigSheet}>
                    <CalendarClock size={14} /> Configurar día
                  </button>
                )}
              </div>
            </div>

            {/* Rehearsal Attendance RSVP */}
            <div
              className="stack-sm"
              style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}
            >
              <div className="row-between" style={{ gap: 8 }}>
                <span style={{ fontSize: '0.84rem', fontWeight: 600 }}>
                  Confirmar asistencia al ensayo
                </span>
                <div className="row-wrap" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${myAttendanceStatus === 'going' ? 'btn-ok' : 'btn-tinted'}`}
                    onClick={() => setRehearsalAttendance('going')}
                  >
                    <Check size={14} /> Voy
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${myAttendanceStatus === 'late' ? 'btn-soft' : 'btn-tinted'}`}
                    onClick={() => setRehearsalAttendance('late')}
                  >
                    <Clock size={14} /> Llego tarde
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${myAttendanceStatus === 'cant' ? 'btn-danger' : 'btn-tinted'}`}
                    onClick={() => setRehearsalAttendance('cant')}
                  >
                    <X size={14} /> No puedo
                  </button>
                </div>
              </div>

              {attendanceEntries.length > 0 && (
                <div className="row-wrap" style={{ gap: 6 }}>
                  {attendanceEntries.map(([uid, att]) => (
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
                          ? 'Llega tarde'
                          : 'No puede'}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* 1) NEW SONGS IN STUDY PIPELINE (Not in Repertorio yet!) */}
          <section className="stack-sm">
            <div>
              <h3>Canciones nuevas en estudio ({newStudySongs.length})</h3>
              <p className="muted" style={{ margin: '2px 0 0', fontSize: '0.82rem' }}>
                Primero se estudian en casa y se prueban en el ensayo. Luego de editar letra y acordes, el líder aprueba su ingreso al repertorio.
              </p>
            </div>

            {newStudySongs.length === 0 ? (
              <div className="surface-tinted muted" style={{ fontSize: '0.88rem' }}>
                No hay canciones nuevas en estudio para este ensayo.
              </div>
            ) : (
              <div className="stack-sm">
                {newStudySongs.map((rs) => {
                  const voted = Boolean(rs.votes?.includes(currentUser?.uid || ''));
                  const hasChords = Boolean(rs.lyricsChords?.trim());
                  const studiedByMe = Boolean(
                    currentUser && rs.studiedByUids?.includes(currentUser.uid)
                  );
                  const studiedNames = (rs.studiedByUids || []).map(
                    (uid) => userMap.get(uid)?.displayName?.split(' ')[0] || 'Músico'
                  );
                  return (
                    <article key={rs.id} className="surface-panel stack-sm">
                      <div className="row-between" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div className="row-wrap" style={{ gap: 6 }}>
                            <strong style={{ fontSize: '1rem' }}>{rs.title}</strong>
                            <span className="key-badge">{rs.suggestedKey}</span>
                            {rs.postponedCount > 0 && (
                              <span className="pill pill-warn">
                                Pospuesta {rs.postponedCount}×
                              </span>
                            )}
                          </div>
                          <div className="muted" style={{ fontSize: '0.82rem', marginTop: 2 }}>
                            {rs.artist} · {rs.tempo === 'rapida' ? 'Rápida' : 'Lenta'} · propuesta por{' '}
                            <strong>{rs.proposedByName}</strong>
                            {hasChords ? ' · Con acordes' : ' · Falta cargar letra/acordes'}
                          </div>
                        </div>

                        <button
                          type="button"
                          className={`btn btn-sm ${voted ? 'btn-primary' : 'btn-tinted'}`}
                          onClick={() => toggleRehearsalSongVote(rs.id)}
                          aria-label="Apoyar canción para ensayo"
                        >
                          <ChevronUp size={15} strokeWidth={2.4} />
                          <span>{rs.votes?.length || 0}</span>
                        </button>
                      </div>

                      {rs.note && (
                        <p className="muted" style={{ margin: 0, fontSize: '0.86rem' }}>
                          “{rs.note}”
                        </p>
                      )}

                      {studiedNames.length > 0 && (
                        <div className="muted" style={{ fontSize: '0.79rem' }}>
                          Ya la estudiaron ({studiedNames.length}):{' '}
                          <strong style={{ color: 'var(--ok)' }}>{studiedNames.join(', ')}</strong>
                        </div>
                      )}

                      <div className="row-between">
                        <div className="row-wrap" style={{ gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-sm btn-tinted"
                            onClick={() => openDraftInAtril(rs)}
                          >
                            <BookOpen size={14} /> Estudiar en Atril
                          </button>
                          <button
                            type="button"
                            className={`btn btn-sm ${studiedByMe ? 'btn-ok' : 'btn-tinted'}`}
                            onClick={() => toggleRehearsalSongStudied(rs.id)}
                          >
                            <Check size={14} />
                            <span>
                              {studiedByMe ? 'Ya la estudié' : 'Marcar estudiada'} (
                              {rs.studiedByUids?.length || 0})
                            </span>
                          </button>
                          {rs.youtubeUrl && (
                            <a
                              href={rs.youtubeUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="btn btn-sm btn-tinted"
                            >
                              <ExternalLink size={13} /> Escuchar
                            </a>
                          )}
                        </div>

                        <div className="row-wrap" style={{ gap: 6 }}>
                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                className="btn btn-sm btn-soft"
                                onClick={() => openEditDraft(rs)}
                              >
                                <Edit3 size={14} /> Editar acordes
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm btn-ok"
                                onClick={() => {
                                  if (!rs.lyricsChords?.trim()) {
                                    showToast(
                                      'Edita y agrega la letra y acordes antes de subirla al repertorio.',
                                      'info'
                                    );
                                    openEditDraft(rs);
                                    return;
                                  }
                                  void promoteRehearsalSongToRepertoire(rs.id, false);
                                }}
                              >
                                <Check size={14} /> Al repertorio
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm btn-primary"
                                title="Aprobar al repertorio y agregar directo a la setlist del próximo domingo"
                                onClick={() => {
                                  if (!rs.lyricsChords?.trim()) {
                                    showToast(
                                      'Edita y agrega la letra y acordes antes de estrenarla este domingo.',
                                      'info'
                                    );
                                    openEditDraft(rs);
                                    setAlsoAddToSundayOnPromote(true);
                                    return;
                                  }
                                  void promoteRehearsalSongToRepertoire(rs.id, true);
                                }}
                              >
                                <Sparkles size={14} /> + Estrenar domingo
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm btn-tinted"
                                title="Si no se logró aprender hoy, pasar al siguiente ensayo"
                                onClick={() => postponeRehearsalSong(rs.id)}
                              >
                                <Forward size={14} /> Posponer
                              </button>
                            </>
                          )}
                          {(isAdmin || rs.proposedByUid === currentUser?.uid) && (
                            <button
                              type="button"
                              className="btn btn-sm btn-icon btn-danger"
                              aria-label="Eliminar canción de ensayo"
                              onClick={() => {
                                if (window.confirm(`¿Eliminar "${rs.title}" de la lista de ensayo?`)) {
                                  void deleteRehearsalSong(rs.id);
                                }
                              }}
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* 2) EXISTING REPERTOIRE SONGS PROPOSED FOR REHEARSAL */}
          <section className="stack-sm">
            <h3>Del repertorio para repasar en el ensayo ({repoPracticeSongs.length})</h3>
            {repoPracticeSongs.length === 0 ? (
              <div className="surface-tinted muted" style={{ fontSize: '0.88rem' }}>
                Ninguna canción del repertorio pedida para repasar aún.
              </div>
            ) : (
              <div className="list-group">
                {repoPracticeSongs.map((rs) => {
                  const voted = Boolean(rs.votes?.includes(currentUser?.uid || ''));
                  return (
                    <div key={rs.id} className="list-row" style={{ flexWrap: 'wrap' }}>
                      <div
                        className="list-row-main"
                        style={{ cursor: 'pointer', minWidth: 180 }}
                        onClick={() => openDraftInAtril(rs)}
                      >
                        <div className="list-row-title">
                          {rs.title}{' '}
                          {rs.postponedCount > 0 && (
                            <span className="pill pill-warn">Pospuesta {rs.postponedCount}×</span>
                          )}
                        </div>
                        <div className="list-row-sub">
                          {rs.artist} · Tono {rs.suggestedKey} · por {rs.proposedByName}
                          {rs.note ? ` · “${rs.note}”` : ''}
                        </div>
                      </div>

                      <div className="list-row-end">
                        <button
                          type="button"
                          className={`btn btn-sm ${voted ? 'btn-primary' : 'btn-tinted'}`}
                          onClick={() => toggleRehearsalSongVote(rs.id)}
                        >
                          <ChevronUp size={14} /> {rs.votes?.length || 0}
                        </button>
                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              className="btn btn-sm btn-ok"
                              title="Marcar como ya repasada"
                              onClick={() => markRehearsalPracticeDone(rs.id)}
                            >
                              <Check size={14} /> Lista
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-tinted"
                              onClick={() => postponeRehearsalSong(rs.id)}
                            >
                              <Forward size={14} /> Posponer
                            </button>
                          </>
                        )}
                        {(isAdmin || rs.proposedByUid === currentUser?.uid) && (
                          <button
                            type="button"
                            className="btn btn-sm btn-icon btn-danger"
                            aria-label="Quitar"
                            onClick={() => deleteRehearsalSong(rs.id)}
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : viewMode === 'sunday' ? (
        /* SUNDAY SERVICE PROPOSALS (Repertoire songs -> Sunday Setlist) */
        <div className="stack-sm">
          <p className="muted" style={{ margin: 0, fontSize: '0.86rem' }}>
            Canciones del repertorio propuestas para el{' '}
            <span style={{ textTransform: 'capitalize' }}>{formatSpanishDate(nextSundayISO)}</span>.
          </p>

          {sundayProposals.length === 0 ? (
            <div className="surface-panel" style={{ textAlign: 'center', padding: 28 }}>
              <p className="muted" style={{ margin: 0 }}>
                Sin propuestas del repertorio para este domingo todavía.
              </p>
            </div>
          ) : (
            sundayProposals.map((p) => {
              const voted = Boolean(p.votes?.includes(currentUser?.uid || ''));
              return (
                <article key={p.id} className="surface-panel stack-sm">
                  <div className="row-between" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="row-wrap" style={{ gap: 6 }}>
                        <strong style={{ fontSize: '1rem' }}>{p.title}</strong>
                        <span className="key-badge">{p.suggestedKey}</span>
                      </div>
                      <div className="muted" style={{ fontSize: '0.82rem', marginTop: 2 }}>
                        {p.artist} · {p.tempo === 'rapida' ? 'Rápida' : 'Lenta'} · por{' '}
                        <strong>{p.proposedByName}</strong>
                      </div>
                    </div>

                    {p.status === 'pending' ? (
                      <button
                        type="button"
                        className={`btn btn-sm ${voted ? 'btn-primary' : 'btn-tinted'}`}
                        onClick={() => toggleProposalVote(p.id)}
                      >
                        <ChevronUp size={15} strokeWidth={2.4} />
                        <span>{p.votes?.length || 0}</span>
                      </button>
                    ) : (
                      <span className={`pill ${p.status === 'approved' ? 'pill-ok' : 'pill-danger'}`}>
                        {p.status === 'approved' ? 'En setlist' : 'Descartada'}
                      </span>
                    )}
                  </div>

                  {p.note && (
                    <p className="muted" style={{ margin: 0, fontSize: '0.86rem' }}>
                      “{p.note}”
                    </p>
                  )}

                  <div className="row-between">
                    <div>
                      {p.youtubeUrl && (
                        <a
                          href={p.youtubeUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="btn btn-sm btn-tinted"
                        >
                          <ExternalLink size={13} /> Escuchar
                        </a>
                      )}
                    </div>
                    <div className="row-wrap">
                      {isAdmin && p.status === 'pending' && (
                        <>
                          <button
                            type="button"
                            className="btn btn-sm btn-ok"
                            onClick={() => approveProposal(p.id)}
                          >
                            <Check size={14} /> Aceptar al domingo
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-tinted"
                            onClick={() => rejectProposal(p.id)}
                          >
                            <X size={14} /> Descartar
                          </button>
                        </>
                      )}
                      {(isAdmin ||
                        (p.proposedByUid === currentUser?.uid && p.status === 'pending')) && (
                        <button
                          type="button"
                          className="btn btn-sm btn-icon btn-danger"
                          aria-label="Eliminar"
                          onClick={() => deleteProposal(p.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      ) : (
        /* SONG ARRANGEMENT / KEY / CHORD / LYRIC EDITS ON REPERTOIRE SONGS */
        <div className="stack-sm">
          <p className="muted" style={{ margin: 0, fontSize: '0.86rem' }}>
            Cambios de tonalidad, acordes, notas o letra propuestos por los músicos. Al aceptarlos el líder, se reflejan al instante en todos los dispositivos y en el repertorio.
          </p>

          {groupSongEdits.length === 0 ? (
            <div className="surface-panel stack-sm" style={{ textAlign: 'center', padding: 28 }}>
              <p className="muted" style={{ margin: 0 }}>
                No hay propuestas de arreglos sobre canciones del repertorio.
              </p>
              <p className="muted" style={{ margin: 0, fontSize: '0.82rem' }}>
                Puedes proponer un cambio desde el botón <strong>Proponer arreglo</strong> dentro del Atril de cualquier canción o tocando <strong>+ Proponer</strong>.
              </p>
            </div>
          ) : (
            groupSongEdits.map((edit) => {
              const keyChanged = edit.originalKey !== edit.proposedKey;
              const notesChanged =
                (edit.originalRehearsalNotes || '') !== (edit.proposedRehearsalNotes || '');
              const lyricsChanged =
                edit.originalLyricsChords.trim() !== edit.proposedLyricsChords.trim();
              const isExpanded = expandedEditId === edit.id;
              const repoSong = songs.find((s) => s.id === edit.songId);

              return (
                <article key={edit.id} className="surface-panel stack-sm">
                  <div
                    className="row-between"
                    style={{ alignItems: 'flex-start', flexWrap: 'nowrap', gap: 8 }}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="row-wrap" style={{ gap: 6 }}>
                        <strong style={{ fontSize: '1rem' }}>{edit.songTitle}</strong>
                        <span className="key-badge">
                          {keyChanged
                            ? `Tono ${edit.originalKey} → ${edit.proposedKey}`
                            : `Tono ${edit.proposedKey}`}
                        </span>
                        {lyricsChanged && <span className="pill pill-accent">Letra / Acordes</span>}
                        {notesChanged && <span className="pill">Nota ensayo</span>}
                      </div>
                      <div className="muted" style={{ fontSize: '0.82rem', marginTop: 2 }}>
                        Propuesto por <strong>{edit.proposedByName}</strong> ·{' '}
                        {new Date(edit.createdAt).toLocaleDateString('es-ES', {
                          day: '2-digit',
                          month: 'short',
                        })}
                      </div>
                    </div>

                    <span
                      className={`pill ${
                        edit.status === 'accepted'
                          ? 'pill-ok'
                          : edit.status === 'rejected'
                            ? 'pill-danger'
                            : 'pill-warn'
                      }`}
                    >
                      {edit.status === 'accepted'
                        ? 'Aplicado'
                        : edit.status === 'rejected'
                          ? 'Descartado'
                          : 'Pendiente'}
                    </span>
                  </div>

                  <p style={{ margin: 0, fontSize: '0.9rem', fontWeight: 600 }}>
                    “{edit.summaryNote}”
                  </p>

                  {edit.proposedRehearsalNotes && (
                    <div className="muted" style={{ fontSize: '0.83rem' }}>
                      <strong>Nota de arreglo propuesta:</strong> {edit.proposedRehearsalNotes}
                    </div>
                  )}

                  {isExpanded && (
                    <div
                      className="stack-sm"
                      style={{
                        paddingTop: 10,
                        borderTop: '1px solid var(--border)',
                        maxHeight: 340,
                        overflowY: 'auto',
                      }}
                    >
                      <div className="muted" style={{ fontSize: '0.78rem', fontWeight: 600 }}>
                        Vista previa propuesta (Tono {edit.proposedKey}):
                      </div>
                      <ChordSheet
                        lines={parseAndTransposeLyrics(
                          edit.proposedLyricsChords,
                          0,
                          edit.proposedKey
                        )}
                        fontSize={14}
                      />
                    </div>
                  )}

                  <div className="row-between">
                    <div className="row-wrap" style={{ gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-sm btn-tinted"
                        onClick={() => setExpandedEditId(isExpanded ? null : edit.id)}
                      >
                        {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        <span>{isExpanded ? 'Ocultar cifra' : 'Revisar letra y acordes'}</span>
                      </button>
                      {repoSong && (
                        <button
                          type="button"
                          className="btn btn-sm btn-tinted"
                          onClick={() => onOpenSong(repoSong, edit.proposedKey, null, true)}
                        >
                          <BookOpen size={14} /> Ver en Atril
                        </button>
                      )}
                    </div>

                    <div className="row-wrap" style={{ gap: 6 }}>
                      {isAdmin && edit.status === 'pending' && (
                        <>
                          <button
                            type="button"
                            className="btn btn-sm btn-ok"
                            onClick={() => acceptSongEdit(edit.id)}
                          >
                            <Check size={14} /> Aceptar cambio
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-tinted"
                            onClick={() => rejectSongEdit(edit.id)}
                          >
                            <X size={14} /> Descartar
                          </button>
                        </>
                      )}
                      {(isAdmin ||
                        (edit.proposedByUid === currentUser?.uid &&
                          edit.status === 'pending')) && (
                        <button
                          type="button"
                          className="btn btn-sm btn-icon btn-danger"
                          aria-label="Eliminar propuesta de arreglo"
                          onClick={() => deleteSongEdit(edit.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {/* Contextual FAB for All Musicians & Leader */}
      <button
        type="button"
        className="fab no-print"
        onClick={() => {
          const initialId = selectedSongId || songs[0]?.id || '';
          if (viewMode === 'edits' && songs.length > 0) {
            setProposalTarget('song_edit');
            selectSongForEditForm(initialId);
          } else if (viewMode === 'sunday' && songs.length > 0) {
            setProposalTarget('repo_for_sunday');
            setSelectedSongId(initialId);
          } else {
            setProposalTarget('new_for_rehearsal');
            if (!selectedSongId && songs[0]) setSelectedSongId(songs[0].id);
          }
          proposeSheetRef.current?.showModal();
        }}
      >
        <Plus size={18} strokeWidth={2.2} />
        <span>Proponer</span>
      </button>

      {/* BOTTOM SHEET 1: Propose Song (New for Rehearsal, Repertoire for Rehearsal, or Repertoire for Sunday) */}
      <dialog ref={proposeSheetRef} aria-labelledby="prop-sheet-title">
        <div className="sheet-handle" />
        <form onSubmit={handleProposeSubmit} className="stack">
          <div className="row-between">
            <h2 id="prop-sheet-title">Nueva propuesta</h2>
            <button
              type="button"
              className="btn btn-sm btn-icon btn-tinted"
              aria-label="Cerrar"
              onClick={() => proposeSheetRef.current?.close()}
            >
              <X size={16} />
            </button>
          </div>

          <div className="list-group">
            <button
              type="button"
              className="list-row"
              onClick={() => setProposalTarget('new_for_rehearsal')}
            >
              <div className="list-row-main">
                <div className="list-row-title">Canción NUEVA → Para estudiar y ensayar</div>
                <div className="list-row-sub">
                  Se estudia antes del ensayo; luego el líder edita acordes y decide si entra al repertorio
                </div>
              </div>
              {proposalTarget === 'new_for_rehearsal' && <Check size={18} color="var(--accent)" />}
            </button>

            {songs.length > 0 && (
              <>
                <button
                  type="button"
                  className="list-row"
                  onClick={() => setProposalTarget('repo_for_rehearsal')}
                >
                  <div className="list-row-main">
                    <div className="list-row-title">Del repertorio → Para practicar en el ensayo</div>
                    <div className="list-row-sub">Repasar una canción que ya existe en el repertorio</div>
                  </div>
                  {proposalTarget === 'repo_for_rehearsal' && (
                    <Check size={18} color="var(--accent)" />
                  )}
                </button>

                <button
                  type="button"
                  className="list-row"
                  onClick={() => setProposalTarget('repo_for_sunday')}
                >
                  <div className="list-row-main">
                    <div className="list-row-title">Del repertorio → Para el próximo domingo</div>
                    <div className="list-row-sub">Sugerirla directo para la setlist dominical</div>
                  </div>
                  {proposalTarget === 'repo_for_sunday' && <Check size={18} color="var(--accent)" />}
                </button>

                <button
                  type="button"
                  className="list-row"
                  onClick={() => {
                    setProposalTarget('song_edit');
                    selectSongForEditForm(selectedSongId || songs[0].id);
                  }}
                >
                  <div className="list-row-main">
                    <div className="list-row-title">Arreglo / cambio a canción del repertorio</div>
                    <div className="list-row-sub">
                      Proponer cambio de tonalidad, acorde o letra para que el líder lo apruebe
                    </div>
                  </div>
                  {proposalTarget === 'song_edit' && <Check size={18} color="var(--accent)" />}
                </button>
              </>
            )}
          </div>

          {proposalTarget === 'new_for_rehearsal' ? (
            <div className="stack-sm">
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="p-title">Título de la canción nueva</label>
                  <input
                    id="p-title"
                    type="text"
                    required
                    placeholder="Ej. La Bondad de Dios"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="p-artist">Artista / Ministerio</label>
                  <input
                    id="p-artist"
                    type="text"
                    placeholder="Ej. Bethel Music"
                    value={artist}
                    onChange={(e) => setArtist(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid-3">
                <div className="field">
                  <label htmlFor="p-key">Tono sugerido</label>
                  <select
                    id="p-key"
                    value={suggestedKey}
                    onChange={(e) => setSuggestedKey(e.target.value)}
                  >
                    {MUSICAL_KEYS.map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="p-tempo">Sección</label>
                  <select
                    id="p-tempo"
                    value={tempo}
                    onChange={(e) => setTempo(e.target.value as SongTempo)}
                  >
                    <option value="lenta">Lenta (Adoración)</option>
                    <option value="rapida">Rápida (Alabanza)</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="p-yt">Link de YouTube (para estudiarla)</label>
                  <input
                    id="p-yt"
                    type="url"
                    placeholder="https://youtube.com/..."
                    value={youtubeUrl}
                    onChange={(e) => setYoutubeUrl(e.target.value)}
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="p-chords">Borrador de letra y acordes (opcional)</label>
                <textarea
                  id="p-chords"
                  className="mono-input"
                  rows={5}
                  placeholder="Puedes pegar un borrador de acordes aquí o el líder lo completará en el ensayo..."
                  value={draftChords}
                  onChange={(e) => setDraftChords(e.target.value)}
                />
              </div>
            </div>
          ) : proposalTarget === 'song_edit' ? (
            <div className="stack-sm">
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="p-edit-song">Canción del repertorio a modificar</label>
                  <select
                    id="p-edit-song"
                    value={selectedSongId}
                    onChange={(e) => selectSongForEditForm(e.target.value)}
                  >
                    {songs.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title} — {s.artist} ({s.originalKey})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="p-edit-key">Tonalidad propuesta</label>
                  <select
                    id="p-edit-key"
                    value={suggestedKey}
                    onChange={(e) => setSuggestedKey(e.target.value)}
                  >
                    {MUSICAL_KEYS.map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="field">
                <label htmlFor="p-edit-rnote">Nota de arreglo / ensayo (opcional)</label>
                <input
                  id="p-edit-rnote"
                  type="text"
                  placeholder="Ej. Bajo marca C# en el coro"
                  value={editRehearsalNoteInput}
                  onChange={(e) => setEditRehearsalNoteInput(e.target.value)}
                />
              </div>

              <div className="field">
                <div className="row-between" style={{ gap: 6, flexWrap: 'wrap' }}>
                  <label htmlFor="p-edit-chords">Letra y acordes propuestos</label>
                  {(() => {
                    const baseSong = songs.find((s) => s.id === selectedSongId);
                    if (!baseSong || suggestedKey === baseSong.originalKey) return null;
                    return (
                      <button
                        type="button"
                        className="btn btn-sm btn-tinted"
                        onClick={() => {
                          const diff = getSemitoneDiff(baseSong.originalKey, suggestedKey);
                          const transposed = parseAndTransposeLyrics(
                            baseSong.lyricsChords,
                            diff,
                            suggestedKey
                          )
                            .map((l) => l.text)
                            .join('\n');
                          setDraftChords(transposed);
                        }}
                      >
                        Transponer acordes a {suggestedKey}
                      </button>
                    );
                  })()}
                </div>
                <textarea
                  id="p-edit-chords"
                  className="mono-input"
                  rows={7}
                  value={draftChords}
                  onChange={(e) => setDraftChords(e.target.value)}
                />
              </div>
            </div>
          ) : (
            <div className="grid-2">
              <div className="field">
                <label htmlFor="p-repo-song">Canción del repertorio</label>
                <select
                  id="p-repo-song"
                  value={selectedSongId}
                  onChange={(e) => {
                    setSelectedSongId(e.target.value);
                    const found = songs.find((s) => s.id === e.target.value);
                    if (found) setSuggestedKey(found.originalKey);
                  }}
                >
                  {songs.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title} — {s.artist}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="p-repo-key">Tono sugerido</label>
                <select
                  id="p-repo-key"
                  value={suggestedKey}
                  onChange={(e) => setSuggestedKey(e.target.value)}
                >
                  {MUSICAL_KEYS.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="field">
            <label htmlFor="p-note">
              {proposalTarget === 'song_edit'
                ? '¿Qué cambio propones? *'
                : 'Nota para el equipo (opcional)'}
            </label>
            <input
              id="p-note"
              type="text"
              required={proposalTarget === 'song_edit'}
              placeholder={
                proposalTarget === 'song_edit'
                  ? 'Ej. Cambiar tonalidad a La (A) y corregir letra del puente'
                  : 'Ej. Escuchen la versión en vivo antes del ensayo'
              }
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          <button type="submit" className="btn btn-primary btn-block">
            {proposalTarget === 'song_edit' ? (
              <>
                <GitPullRequest size={16} /> Enviar arreglo al líder
              </>
            ) : (
              'Enviar propuesta'
            )}
          </button>
        </form>
      </dialog>

      {/* BOTTOM SHEET 2: Leader Weekly Rehearsal Day & One-Time Override */}
      <dialog ref={configSheetRef} aria-labelledby="reh-cfg-title">
        <div className="sheet-handle" />
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            await saveRehearsalConfig({
              weekday: cfgWeekday,
              time: cfgTime,
              notes: cfgNotes,
              autoNotifyEnabled: cfgAutoNotify,
              overrideOriginalDate: useOverride ? nextRehearsal.regularDate : undefined,
              overrideNewDate: useOverride ? ovDate : undefined,
              overrideNewTime: useOverride ? ovTime : undefined,
              overrideReason: useOverride ? ovReason : undefined,
            });
            configSheetRef.current?.close();
          }}
        >
          <div className="row-between">
            <h2 id="reh-cfg-title">Configurar día de ensayo</h2>
            <button
              type="button"
              className="btn btn-sm btn-icon btn-tinted"
              aria-label="Cerrar"
              onClick={() => configSheetRef.current?.close()}
            >
              <X size={16} />
            </button>
          </div>

          <div className="grid-2">
            <div className="field">
              <label htmlFor="cfg-day">Día semanal fijo</label>
              <select
                id="cfg-day"
                value={cfgWeekday}
                onChange={(e) => setCfgWeekday(Number(e.target.value))}
              >
                {WEEKDAY_NAMES.map((name, idx) => (
                  <option key={name} value={idx}>
                    Todos los {name}s
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="cfg-time">Horario fijo</label>
              <input
                id="cfg-time"
                type="time"
                required
                value={cfgTime}
                onChange={(e) => setCfgTime(e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="cfg-notes">Indicaciones generales del ensayo (opcional)</label>
            <input
              id="cfg-notes"
              type="text"
              placeholder="Ej. Templo principal · Traer auriculares"
              value={cfgNotes}
              onChange={(e) => setCfgNotes(e.target.value)}
            />
          </div>

          <label className="row-wrap" style={{ cursor: 'pointer', fontSize: '0.88rem' }}>
            <input
              type="checkbox"
              checked={cfgAutoNotify}
              onChange={(e) => setCfgAutoNotify(e.target.checked)}
              style={{ width: 20, height: 20, minHeight: 20 }}
            />
            <span>
              <strong>Push automático 2 horas antes</strong> (a todos los músicos + líder, recordando estudiar canciones nuevas)
            </span>
          </label>

          {/* One-time exception / override */}
          <div className="surface-tinted stack-sm">
            <div className="row-between">
              <label className="row-wrap" style={{ cursor: 'pointer', fontWeight: 600, fontSize: '0.9rem' }}>
                <input
                  type="checkbox"
                  checked={useOverride}
                  onChange={(e) => setUseOverride(e.target.checked)}
                  style={{ width: 18, height: 18, minHeight: 18 }}
                />
                <span>Cambiar fecha/hora por única vez</span>
              </label>
              {useOverride && (
                <button
                  type="button"
                  className="btn btn-sm btn-tinted"
                  onClick={() => setUseOverride(false)}
                >
                  <RotateCcw size={13} /> Volver al fijo
                </button>
              )}
            </div>

            {useOverride && (
              <div className="stack-sm">
                <div className="grid-2">
                  <div className="field">
                    <label htmlFor="ov-date">Nueva fecha excepcional</label>
                    <input
                      id="ov-date"
                      type="date"
                      required
                      value={ovDate}
                      onChange={(e) => setOvDate(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="ov-time">Horario de ese día</label>
                    <input
                      id="ov-time"
                      type="time"
                      required
                      value={ovTime}
                      onChange={(e) => setOvTime(e.target.value)}
                    />
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="ov-reason">Motivo (opcional)</label>
                  <input
                    id="ov-reason"
                    type="text"
                    placeholder="Ej. Pasado al viernes por evento especial"
                    value={ovReason}
                    onChange={(e) => setOvReason(e.target.value)}
                  />
                </div>
                <p className="muted" style={{ margin: 0, fontSize: '0.78rem' }}>
                  Una vez pasada esta fecha, la agenda vuelve sola al día semanal fijo.
                </p>
              </div>
            )}
          </div>

          <button type="submit" className="btn btn-primary btn-block">
            Guardar configuración de ensayo
          </button>
        </form>
      </dialog>

      {/* BOTTOM SHEET 3: Leader Edit New-Song Chords & Lyrics Before Adding to Repertoire */}
      <dialog ref={editDraftSheetRef} aria-labelledby="draft-edit-title">
        <div className="sheet-handle" />
        {editingDraft && (
          <div className="stack">
            <div className="row-between">
              <h2 id="draft-edit-title">Editar acordes y letra (Ensayo)</h2>
              <button
                type="button"
                className="btn btn-sm btn-icon btn-tinted"
                aria-label="Cerrar"
                onClick={() => editDraftSheetRef.current?.close()}
              >
                <X size={16} />
              </button>
            </div>

            {/* Free Lyrics Search + CifraClub/File helpers */}
            <div className="surface-tinted stack-sm">
              <div className="row-wrap" style={{ flexWrap: 'nowrap' }}>
                <input
                  type="search"
                  placeholder="Buscar letra gratis en LRCLIB..."
                  value={apiQuery}
                  onChange={(e) => setApiQuery(e.target.value)}
                  style={{ flex: 1, minHeight: 40, background: 'var(--surface)' }}
                />
                <button
                  type="button"
                  className="btn btn-sm btn-soft"
                  disabled={apiLoading}
                  onClick={async () => {
                    if (!apiQuery.trim()) return;
                    setApiLoading(true);
                    try {
                      const res = await searchFreeLyricsApi(apiQuery);
                      setLyricsResults(res);
                    } finally {
                      setApiLoading(false);
                    }
                  }}
                >
                  {apiLoading ? '...' : 'Buscar'}
                </button>
              </div>

              <div className="row-wrap" style={{ gap: 6 }}>
                <a
                  href={`https://www.cifraclub.com/?q=${encodeURIComponent(
                    `${editingDraft.title} ${editingDraft.artist}`
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-sm"
                >
                  <ExternalLink size={13} /> CifraClub
                </a>
                <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                  <FileUp size={13} /> Archivo .cho/.txt
                  <input
                    type="file"
                    accept=".cho,.chopro,.crd,.txt"
                    style={{ display: 'none' }}
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const txt = await f.text();
                      const { cleaned, detectedKey } = cleanPastedChordSheet(txt);
                      setEditingDraft({
                        ...editingDraft,
                        lyricsChords: cleaned,
                        suggestedKey:
                          detectedKey && (MUSICAL_KEYS as readonly string[]).includes(detectedKey)
                            ? detectedKey
                            : editingDraft.suggestedKey,
                      });
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              {lyricsResults.length > 0 && (
                <div className="list-group" style={{ maxHeight: 150, overflowY: 'auto' }}>
                  {lyricsResults.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      className="list-row"
                      onClick={() => {
                        setEditingDraft({
                          ...editingDraft,
                          lyricsChords: r.plainLyrics || editingDraft.lyricsChords,
                        });
                        setLyricsResults([]);
                      }}
                    >
                      <div className="list-row-main">
                        <div className="list-row-title">{r.trackName}</div>
                        <div className="list-row-sub">{r.artistName}</div>
                      </div>
                      <span className="pill pill-accent">Pegar letra</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <form
              className="stack-sm"
              onSubmit={async (e) => {
                e.preventDefault();
                await updateRehearsalSongDraft(editingDraft.id, {
                  title: editingDraft.title,
                  artist: editingDraft.artist,
                  suggestedKey: editingDraft.suggestedKey,
                  tempo: editingDraft.tempo,
                  bpm: editingDraft.bpm,
                  youtubeUrl: editingDraft.youtubeUrl,
                  rehearsalNotes: editingDraft.rehearsalNotes,
                  lyricsChords: editingDraft.lyricsChords,
                  note: editingDraft.note,
                });
                editDraftSheetRef.current?.close();
              }}
            >
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="ed-title">Título</label>
                  <input
                    id="ed-title"
                    type="text"
                    required
                    value={editingDraft.title}
                    onChange={(e) => setEditingDraft({ ...editingDraft, title: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="ed-artist">Artista</label>
                  <input
                    id="ed-artist"
                    type="text"
                    value={editingDraft.artist}
                    onChange={(e) => setEditingDraft({ ...editingDraft, artist: e.target.value })}
                  />
                </div>
              </div>

              <div className="grid-3">
                <div className="field">
                  <label htmlFor="ed-key">Tono</label>
                  <select
                    id="ed-key"
                    value={editingDraft.suggestedKey}
                    onChange={(e) =>
                      setEditingDraft({ ...editingDraft, suggestedKey: e.target.value })
                    }
                  >
                    {MUSICAL_KEYS.map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="ed-tempo">Sección destino</label>
                  <select
                    id="ed-tempo"
                    value={editingDraft.tempo}
                    onChange={(e) =>
                      setEditingDraft({ ...editingDraft, tempo: e.target.value as SongTempo })
                    }
                  >
                    <option value="lenta">Lenta (Adoración)</option>
                    <option value="rapida">Rápida (Alabanza)</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="ed-bpm">BPM</label>
                  <input
                    id="ed-bpm"
                    type="number"
                    min={40}
                    max={220}
                    value={editingDraft.bpm || ''}
                    onChange={(e) =>
                      setEditingDraft({
                        ...editingDraft,
                        bpm: e.target.value ? Number(e.target.value) : undefined,
                      })
                    }
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="ed-rnotes">Notas del ensayo / arreglos de la banda</label>
                <input
                  id="ed-rnotes"
                  type="text"
                  placeholder="Ej. Intro piano 4 compases · Bajo entra en verso 2"
                  value={editingDraft.rehearsalNotes || ''}
                  onChange={(e) =>
                    setEditingDraft({ ...editingDraft, rehearsalNotes: e.target.value })
                  }
                />
              </div>

              <div className="field">
                <div className="row-between">
                  <label htmlFor="ed-lyrics">Letra y acordes</label>
                  <button
                    type="button"
                    className="btn btn-sm btn-soft"
                    disabled={!editingDraft.lyricsChords?.trim()}
                    onClick={() => {
                      const { cleaned } = cleanPastedChordSheet(editingDraft.lyricsChords);
                      setEditingDraft({ ...editingDraft, lyricsChords: cleaned });
                    }}
                  >
                    <Wand2 size={13} /> Limpiar CifraClub
                  </button>
                </div>
                <textarea
                  id="ed-lyrics"
                  className="mono-input"
                  rows={8}
                  value={editingDraft.lyricsChords}
                  onChange={(e) =>
                    setEditingDraft({ ...editingDraft, lyricsChords: e.target.value })
                  }
                />
              </div>

              {editingDraft.lyricsChords.trim() && (
                <div className="surface-tinted row-between" style={{ padding: '8px 12px', fontSize: '0.8rem' }}>
                  <span className="row-wrap" style={{ gap: 6 }}>
                    <Sparkles size={13} color="var(--accent)" />
                    <span>{draftAnalysis.chordCount} acordes detectados</span>
                    {draftAnalysis.estimatedKey && (
                      <span className="pill pill-accent">Tono {draftAnalysis.estimatedKey}</span>
                    )}
                  </span>
                </div>
              )}

              <label className="row-wrap" style={{ cursor: 'pointer', fontSize: '0.86rem' }}>
                <input
                  type="checkbox"
                  checked={alsoAddToSundayOnPromote}
                  onChange={(e) => setAlsoAddToSundayOnPromote(e.target.checked)}
                  style={{ width: 18, height: 18, minHeight: 18 }}
                />
                <span>
                  <strong>Estrenar también este domingo</strong> (agregar directo a la setlist del{' '}
                  {formatSpanishDate(nextSundayISO)})
                </span>
              </label>

              <div className="grid-2">
                <button type="submit" className="btn btn-tinted">
                  Guardar borrador en ensayo
                </button>
                <button
                  type="button"
                  className="btn btn-ok"
                  disabled={!editingDraft.lyricsChords.trim()}
                  onClick={async () => {
                    await updateRehearsalSongDraft(editingDraft.id, {
                      title: editingDraft.title,
                      artist: editingDraft.artist,
                      suggestedKey: editingDraft.suggestedKey,
                      tempo: editingDraft.tempo,
                      bpm: editingDraft.bpm,
                      youtubeUrl: editingDraft.youtubeUrl,
                      rehearsalNotes: editingDraft.rehearsalNotes,
                      lyricsChords: editingDraft.lyricsChords,
                      note: editingDraft.note,
                    });
                    await promoteRehearsalSongToRepertoire(
                      editingDraft.id,
                      alsoAddToSundayOnPromote
                    );
                    editDraftSheetRef.current?.close();
                  }}
                >
                  <Check size={15} />{' '}
                  {alsoAddToSundayOnPromote
                    ? 'Incluir + Estrenar domingo'
                    : 'Guardar e incluir al repertorio'}
                </button>
              </div>
            </form>
          </div>
        )}
      </dialog>
    </div>
  );
}
