import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Edit3,
  Ellipsis,
  ExternalLink,
  FileUp,
  Forward,
  GitPullRequest,
  Plus,
  Sparkles,
  ThumbsUp,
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
import { audioLabel, parseReferenceAudio } from '../lib/audio';
import { formatLongDate } from '../lib/dates';
import { MUSICAL_KEYS, type RehearsalSong, type SongTempo } from '../types';
import { openStudySong } from '../lib/studySong';
import { ActionSheet, type SheetAction } from './Sheet';
import type { OpenSong } from './SongRow';
import { InsertNoteButton } from './SongNotes';
import { ChordSheet } from './ChordSheet';

interface ProposalsViewProps {
  onOpenSong: OpenSong;
}

export function ProposalsView({ onOpenSong }: ProposalsViewProps) {
  const {
    currentUser,
    users,
    activeGroupId,
    nextSundayISO,
    songs,
    proposals,
    rehearsalSongs,
    songEdits,
    proposeRehearsalSong,
    updateRehearsalSongDraft,
    toggleRehearsalSongVote,
    toggleRehearsalSongStudied,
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
  const [expandedEditId, setExpandedEditId] = useState<string | null>(null);
  const [alsoAddToSundayOnPromote, setAlsoAddToSundayOnPromote] = useState<boolean>(false);

  // Bottom Sheets
  const proposeSheetRef = useRef<HTMLDialogElement>(null);
  const [optionsFor, setOptionsFor] = useState<RehearsalSong | null>(null);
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

  const userMap = useMemo(() => new Map(users.map((u) => [u.uid, u])), [users]);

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

  const openProposeSheet = () => {
    setProposalTarget('new_for_rehearsal');
    if (!selectedSongId && songs[0]) setSelectedSongId(songs[0].id);
    proposeSheetRef.current?.showModal();
  };

  /** Moves a studied song to the repertoire; without lyrics it opens the editor first. */
  const promote = (rs: RehearsalSong, toSunday: boolean) => {
    if (rs.lyricsChords?.trim()) {
      void promoteRehearsalSongToRepertoire(rs.id, toSunday);
      return;
    }
    showToast('Primero agrega la letra y los acordes.', 'info');
    openEditDraft(rs);
    setAlsoAddToSundayOnPromote(toSunday);
  };

  const optionsOf = (rs: RehearsalSong): SheetAction[] => {
    const isNew = rs.kind === 'new_song';
    const actions: SheetAction[] = [];
    const audio = parseReferenceAudio(rs.youtubeUrl);
    if (audio) {
      actions.push({ icon: ExternalLink, title: audioLabel(audio), href: audio.href });
    }
    if (isAdmin && isNew) {
      actions.push(
        { icon: Edit3, title: 'Editar letra y acordes', run: () => openEditDraft(rs) },
        { icon: Check, title: 'Pasar al repertorio', run: () => promote(rs, false) },
        {
          icon: Sparkles,
          title: 'Estrenarla el domingo',
          detail: 'Pasa al repertorio y a la lista del próximo domingo',
          run: () => promote(rs, true),
        }
      );
    }
    if (isAdmin && !isNew) {
      actions.push({
        icon: Check,
        title: 'Ya la repasamos',
        run: () => markRehearsalPracticeDone(rs.id),
      });
    }
    if (isAdmin) {
      actions.push({
        icon: Forward,
        title: 'Dejarla para el próximo ensayo',
        run: () => postponeRehearsalSong(rs.id),
      });
    }
    if (isAdmin || rs.proposedByUid === currentUser?.uid) {
      actions.push({
        icon: Trash2,
        title: 'Quitar del ensayo',
        danger: true,
        run: () => {
          if (window.confirm(`¿Quitar "${rs.title}" del ensayo?`)) void deleteRehearsalSong(rs.id);
        },
      });
    }
    return actions;
  };

  const rehearsalCard = (rs: RehearsalSong) => {
    const voted = Boolean(rs.votes?.includes(currentUser?.uid || ''));
    const studied = Boolean(rs.studiedByUids?.includes(currentUser?.uid || ''));
    const studiedNames = (rs.studiedByUids || []).map(
      (uid) => userMap.get(uid)?.displayName?.split(' ')[0] || 'Músico'
    );
    return (
      <article key={rs.id} className="surface-panel stack-sm">
        <SongHeading
          title={rs.title}
          songKey={rs.suggestedKey}
          detail={`${rs.artist}. La propuso ${rs.proposedByName}`}
          onOpen={() => openStudySong(rs, songs, onOpenSong)}
        />
        {rs.note && <p style={{ margin: 0 }}>“{rs.note}”</p>}
        {(rs.postponedCount > 0 || !rs.lyricsChords?.trim()) && (
          <div className="row-wrap">
            {!rs.lyricsChords?.trim() && <span className="pill pill-warn">Falta la letra</span>}
            {rs.postponedCount > 0 && (
              <span className="pill">
                Pospuesta {rs.postponedCount === 1 ? '1 vez' : `${rs.postponedCount} veces`}
              </span>
            )}
          </div>
        )}
        {rs.kind === 'new_song' && studiedNames.length > 0 && (
          <div className="muted">Ya la estudiaron: {studiedNames.join(', ')}</div>
        )}
        <div className="row-wrap" style={{ flexWrap: 'nowrap' }}>
          {rs.kind === 'new_song' && (
            <button
              type="button"
              className={`btn btn-sm ${studied ? 'btn-ok' : 'btn-ink'}`}
              style={{ flex: 1 }}
              aria-pressed={studied}
              onClick={() => void toggleRehearsalSongStudied(rs.id)}
            >
              <Check size={18} /> {studied ? 'Estudiada' : 'Ya la estudié'}
            </button>
          )}
          <VoteButton
            count={rs.votes?.length || 0}
            voted={voted}
            title={rs.title}
            onVote={() => void toggleRehearsalSongVote(rs.id)}
          />
          {optionsOf(rs).length > 0 && (
            <button
              type="button"
              className="btn btn-sm btn-icon btn-tinted"
              style={{ marginLeft: 'auto' }}
              aria-label={`Más opciones de ${rs.title}`}
              onClick={() => setOptionsFor(rs)}
            >
              <Ellipsis size={20} />
            </button>
          )}
        </div>
      </article>
    );
  };

  const isEmpty =
    activeRehearsalItems.length === 0 &&
    sundayProposals.length === 0 &&
    groupSongEdits.length === 0;

  return (
    <div className="stack">
      {isEmpty && (
        <div className="surface-panel stack-sm">
          <h2>No hay canciones nuevas</h2>
          <p className="muted" style={{ margin: 0 }}>
            Propón una para estudiar, para repasar en el ensayo o para el próximo domingo.
          </p>
        </div>
      )}

      {newStudySongs.length > 0 && (
        <section className="stack-sm">
          <h2>Para estudiar</h2>
          <div className="cards">{newStudySongs.map(rehearsalCard)}</div>
        </section>
      )}

      {repoPracticeSongs.length > 0 && (
        <section className="stack-sm">
          <h2>Para repasar en el ensayo</h2>
          <div className="cards">{repoPracticeSongs.map(rehearsalCard)}</div>
        </section>
      )}

      {sundayProposals.length > 0 && (
        <section className="stack-sm">
          <h2>Propuestas para el domingo</h2>
          <div className="cards">
            {sundayProposals.map((p) => (
              <article key={p.id} className="surface-panel stack-sm">
                <SongHeading
                  title={p.title}
                  songKey={p.suggestedKey}
                  detail={`${p.artist}. La propuso ${p.proposedByName}`}
                  onOpen={() => {
                    const song = songs.find((s) => s.id === p.songId);
                    if (song) onOpenSong(song, p.suggestedKey, null, true);
                  }}
                />
                {p.note && <p style={{ margin: 0 }}>“{p.note}”</p>}
                {p.status !== 'pending' && (
                  <div>
                    <span className={`pill ${p.status === 'approved' ? 'pill-ok' : ''}`}>
                      {p.status === 'approved' ? 'Va el domingo' : 'Descartada'}
                    </span>
                  </div>
                )}
                <div className="row-wrap">
                  {isAdmin && p.status === 'pending' && (
                    <>
                      <button
                        type="button"
                        className="btn btn-sm btn-ink"
                        onClick={() => approveProposal(p.id)}
                      >
                        <Check size={18} /> Aceptar
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-tinted"
                        onClick={() => rejectProposal(p.id)}
                      >
                        Descartar
                      </button>
                    </>
                  )}
                  {p.status === 'pending' && (
                    <VoteButton
                      count={p.votes?.length || 0}
                      voted={Boolean(p.votes?.includes(currentUser?.uid || ''))}
                      title={p.title}
                      onVote={() => void toggleProposalVote(p.id)}
                    />
                  )}
                  {(isAdmin
                    ? p.status !== 'pending'
                    : p.proposedByUid === currentUser?.uid && p.status === 'pending') && (
                    <button
                      type="button"
                      className="btn btn-sm btn-icon btn-tinted"
                      style={{ marginLeft: 'auto' }}
                      aria-label={`Eliminar la propuesta de ${p.title}`}
                      onClick={() => {
                        if (window.confirm(`¿Eliminar la propuesta de "${p.title}"?`)) {
                          void deleteProposal(p.id);
                        }
                      }}
                    >
                      <Trash2 size={18} />
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {groupSongEdits.length > 0 && (
        <section className="stack-sm">
          <h2>Arreglos propuestos</h2>
          <div className="cards">
            {groupSongEdits.map((edit) => {
              const keyChanged = edit.originalKey !== edit.proposedKey;
              const notesChanged =
                (edit.originalRehearsalNotes || '') !== (edit.proposedRehearsalNotes || '');
              const lyricsChanged =
                edit.originalLyricsChords.trim() !== edit.proposedLyricsChords.trim();
              const isExpanded = expandedEditId === edit.id;
              const song = songs.find((s) => s.id === edit.songId);
              return (
                <article key={edit.id} className="surface-panel stack-sm">
                  <SongHeading
                    title={edit.songTitle}
                    songKey={edit.proposedKey}
                    detail={`Lo propuso ${edit.proposedByName}`}
                    onOpen={() => song && onOpenSong(song, edit.proposedKey, null, true)}
                  />
                  <p style={{ margin: 0 }}>“{edit.summaryNote}”</p>
                  <div className="row-wrap">
                    {edit.status !== 'pending' && (
                      <span className={`pill ${edit.status === 'accepted' ? 'pill-ok' : ''}`}>
                        {edit.status === 'accepted' ? 'Aplicado' : 'Descartado'}
                      </span>
                    )}
                    {keyChanged && (
                      <span className="pill">
                        Tono: de {edit.originalKey} a {edit.proposedKey}
                      </span>
                    )}
                    {lyricsChanged && <span className="pill">Letra o acordes</span>}
                    {notesChanged && <span className="pill">Nota de ensayo</span>}
                  </div>
                  {notesChanged && edit.proposedRehearsalNotes && (
                    <div className="muted">Nota: {edit.proposedRehearsalNotes}</div>
                  )}
                  <button
                    type="button"
                    className="btn btn-sm btn-tinted"
                    aria-expanded={isExpanded}
                    onClick={() => setExpandedEditId(isExpanded ? null : edit.id)}
                  >
                    {isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                    {isExpanded ? 'Ocultar letra y acordes' : 'Ver letra y acordes'}
                  </button>
                  {isExpanded && (
                    <div style={{ maxHeight: 340, overflowY: 'auto' }}>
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
                  <div className="row-wrap">
                    {isAdmin && edit.status === 'pending' && (
                      <>
                        <button
                          type="button"
                          className="btn btn-sm btn-ink"
                          onClick={() => acceptSongEdit(edit.id)}
                        >
                          <Check size={18} /> Aceptar
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-tinted"
                          onClick={() => rejectSongEdit(edit.id)}
                        >
                          Descartar
                        </button>
                      </>
                    )}
                    {(isAdmin
                      ? edit.status !== 'pending'
                      : edit.proposedByUid === currentUser?.uid && edit.status === 'pending') && (
                      <button
                        type="button"
                        className="btn btn-sm btn-icon btn-tinted"
                        style={{ marginLeft: 'auto' }}
                        aria-label={`Eliminar el arreglo de ${edit.songTitle}`}
                        onClick={() => {
                          if (window.confirm(`¿Eliminar el arreglo de "${edit.songTitle}"?`)) {
                            void deleteSongEdit(edit.id);
                          }
                        }}
                      >
                        <Trash2 size={18} />
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      <button type="button" className="fab no-print" onClick={openProposeSheet}>
        <Plus size={22} /> Proponer
      </button>

      {optionsFor && (
        <ActionSheet
          title={optionsFor.title}
          actions={optionsOf(optionsFor)}
          onClose={() => setOptionsFor(null)}
        />
      )}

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
                <div className="list-row-title">Canción nueva</div>
                <div className="list-row-sub">Para estudiarla y probarla en el ensayo</div>
              </div>
              {proposalTarget === 'new_for_rehearsal' && (
                <Check size={18} color="var(--accent-text)" />
              )}
            </button>

            {songs.length > 0 && (
              <>
                <button
                  type="button"
                  className="list-row"
                  onClick={() => setProposalTarget('repo_for_rehearsal')}
                >
                  <div className="list-row-main">
                    <div className="list-row-title">Repasar en el ensayo</div>
                    <div className="list-row-sub">Una canción que ya está en el repertorio</div>
                  </div>
                  {proposalTarget === 'repo_for_rehearsal' && (
                    <Check size={18} color="var(--accent-text)" />
                  )}
                </button>

                <button
                  type="button"
                  className="list-row"
                  onClick={() => setProposalTarget('repo_for_sunday')}
                >
                  <div className="list-row-main">
                    <div className="list-row-title">Tocar el próximo domingo</div>
                    <div className="list-row-sub">Una canción que ya está en el repertorio</div>
                  </div>
                  {proposalTarget === 'repo_for_sunday' && (
                    <Check size={18} color="var(--accent-text)" />
                  )}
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
                    <div className="list-row-title">Cambiar un arreglo</div>
                    <div className="list-row-sub">Tono, acordes o letra de una canción</div>
                  </div>
                  {proposalTarget === 'song_edit' && <Check size={18} color="var(--accent-text)" />}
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
                  <InsertNoteButton textareaId="p-edit-chords" onChange={setDraftChords} />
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

      {/* BOTTOM SHEET 3: Leader Edit New-Song Chords & Lyrics Before Adding to Repertoire */}
      <dialog ref={editDraftSheetRef} aria-labelledby="draft-edit-title">
        <div className="sheet-handle" />
        {editingDraft && (
          <div className="stack">
            <div className="row-between">
              <h2 id="draft-edit-title">Letra y acordes</h2>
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
                  <div className="row-wrap" style={{ gap: 6 }}>
                    <InsertNoteButton
                      textareaId="ed-lyrics"
                      onChange={(text) => setEditingDraft({ ...editingDraft, lyricsChords: text })}
                    />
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
                <div
                  className="surface-tinted row-between"
                  style={{ padding: '8px 12px', fontSize: '0.9rem' }}
                >
                  <span className="row-wrap" style={{ gap: 6 }}>
                    <Sparkles size={13} color="var(--accent-text)" />
                    <span>{draftAnalysis.chordCount} acordes detectados</span>
                    {draftAnalysis.estimatedKey && (
                      <span className="pill pill-accent">Tono {draftAnalysis.estimatedKey}</span>
                    )}
                  </span>
                </div>
              )}

              <label className="row-wrap" style={{ cursor: 'pointer', fontSize: '0.9rem' }}>
                <input
                  type="checkbox"
                  checked={alsoAddToSundayOnPromote}
                  onChange={(e) => setAlsoAddToSundayOnPromote(e.target.checked)}
                  style={{ width: 18, height: 18, minHeight: 18 }}
                />
                <span>
                  <strong>Estrenar también este domingo</strong> (agregar directo a la setlist del{' '}
                  {formatLongDate(nextSundayISO)})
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

function SongHeading({
  title,
  songKey,
  detail,
  onOpen,
}: {
  title: string;
  songKey: string;
  detail: string;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      className="list-row"
      style={{ padding: 0, minHeight: 44, background: 'none' }}
      onClick={onOpen}
    >
      <span className="list-row-main">
        <span className="list-row-title" style={{ fontSize: '1.0625rem' }}>
          {title}
        </span>
        <span className="list-row-sub" style={{ display: 'block' }}>
          {detail}
        </span>
      </span>
      <span className="key-badge" aria-label={`Tono ${songKey}`}>
        {songKey}
      </span>
    </button>
  );
}

function VoteButton({
  count,
  voted,
  title,
  onVote,
}: {
  count: number;
  voted: boolean;
  title: string;
  onVote: () => void;
}) {
  return (
    <button
      type="button"
      className={`btn btn-sm ${voted ? 'btn-soft' : 'btn-tinted'}`}
      aria-pressed={voted}
      aria-label={`Me gusta ${title}, ${count} ${count === 1 ? 'voto' : 'votos'}`}
      onClick={onVote}
    >
      <ThumbsUp size={18} /> {count}
    </button>
  );
}
