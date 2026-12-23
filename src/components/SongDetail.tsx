import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Edit3,
  ExternalLink,
  GitPullRequest,
  Mic2,
  Minus,
  Pause,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  analyzeSong,
  cleanPastedChordSheet,
  getSemitoneDiff,
  parseAndTransposeLyrics,
  transposeKey,
} from '../lib/chords';
import { MUSICAL_KEYS, type ServiceSongItem, type Song } from '../types';
import { ChordSheet, renderChordToken } from './ChordSheet';

export interface StageQueueContext {
  serviceId?: string;
  items: ServiceSongItem[];
  index: number;
}

interface SongDetailProps {
  song: Song;
  initialKey?: string;
  queue?: StageQueueContext | null;
  initialStageMode?: boolean;
  followingLeader: boolean;
  onToggleFollowLeader: (follow: boolean) => void;
  onNavigateQueue?: (nextIndex: number) => void;
  onBack: () => void;
  onEdit?: (song: Song) => void;
}

export function SongDetail({
  song,
  initialKey,
  queue,
  followingLeader,
  onToggleFollowLeader,
  onNavigateQueue,
  onBack,
  onEdit,
}: SongDetailProps) {
  const {
    currentUser,
    songs,
    updateSongKey,
    deleteSong,
    liveSession,
    broadcastLiveStage,
    stopLiveStage,
    proposeSongEdit,
    showToast,
  } = useApp();
  const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'superadmin';
  const isRepertoireSong = useMemo(() => songs.some((s) => s.id === song.id), [songs, song.id]);

  // Propose Arrangement / Key / Chord / Lyric Edit Bottom Sheet
  const proposeEditSheetRef = useRef<HTMLDialogElement>(null);
  const [editProposedKey, setEditProposedKey] = useState<string>(song.originalKey);
  const [editRehearsalNotes, setEditRehearsalNotes] = useState<string>(song.rehearsalNotes || '');
  const [editLyricsChords, setEditLyricsChords] = useState<string>(song.lyricsChords);
  const [editSummaryNote, setEditSummaryNote] = useState<string>('');
  const [submittingEdit, setSubmittingEdit] = useState(false);

  const initialSemitones = initialKey ? getSemitoneDiff(song.originalKey, initialKey) : 0;
  const [semitones, setSemitones] = useState<number>(initialSemitones);
  // Reset the key in the same render as the song changes: an effect would show (and broadcast to
  // the followers) the new song in the previous song's key for a moment.
  const songKeySignature = `${song.id}|${song.originalKey}|${initialKey || ''}`;
  const [appliedSignature, setAppliedSignature] = useState<string>(songKeySignature);
  if (appliedSignature !== songKeySignature) {
    setAppliedSignature(songKeySignature);
    setSemitones(initialSemitones);
  }
  const [capo, setCapo] = useState<number>(0);
  const [fontSize, setFontSize] = useState<number>(16);
  const [autoScroll, setAutoScroll] = useState(false);
  const [showAnalysis, setShowAnalysis] = useState(false);
  const [twoColumns, setTwoColumns] = useState(false);

  // Visual Metronome + Tap Tempo
  const [metroBpm, setMetroBpm] = useState<number>(
    song.bpm || (song.tempo === 'rapida' ? 124 : 72)
  );
  const [metroOn, setMetroOn] = useState(false);
  const [metroSound, setMetroSound] = useState(false);
  const [beatFlash, setBeatFlash] = useState(false);
  const tapTimesRef = useRef<number[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Touch swipe gesture tracking for prev/next setlist song
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    setMetroBpm(song.bpm || (song.tempo === 'rapida' ? 124 : 72));
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  }, [song.id, song.originalKey, song.bpm, song.tempo, initialKey]);

  const isLeaderBroadcasting = Boolean(
    liveSession?.active && liveSession.leaderUid === currentUser?.uid
  );

  const concertKey = useMemo(
    () => transposeKey(song.originalKey, semitones),
    [song.originalKey, semitones]
  );

  const displayedSemitones = semitones - capo;
  const displayedKey = useMemo(
    () => transposeKey(song.originalKey, displayedSemitones),
    [song.originalKey, displayedSemitones]
  );

  const parsedLines = useMemo(
    () => parseAndTransposeLyrics(song.lyricsChords, displayedSemitones, displayedKey),
    [song.lyricsChords, displayedSemitones, displayedKey]
  );

  const analysis = useMemo(() => analyzeSong(song.lyricsChords), [song.lyricsChords]);

  // Real-time Leader Broadcast sync on song or key change
  useEffect(() => {
    // Followers can only open songs that are in the repertoire
    if (!isLeaderBroadcasting || !isRepertoireSong) return;
    void broadcastLiveStage({
      songId: song.id,
      songKey: concertKey,
      songIndex: queue?.index ?? 0,
      serviceId: queue?.serviceId,
    });
  }, [isLeaderBroadcasting, isRepertoireSong, song.id, concertKey, queue?.index, queue?.serviceId]);

  // Metronome loop
  useEffect(() => {
    if (!metroOn) {
      setBeatFlash(false);
      return;
    }
    const intervalMs = Math.max(250, Math.round(60000 / Math.max(40, Math.min(220, metroBpm))));
    let flashTimeout: number | undefined;
    const tick = () => {
      setBeatFlash(true);
      flashTimeout = window.setTimeout(() => setBeatFlash(false), 100);
      if (metroSound) {
        try {
          if (!audioCtxRef.current) audioCtxRef.current = new AudioContext();
          const ctx = audioCtxRef.current;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.frequency.value = 940;
          gain.gain.setValueAtTime(0.08, ctx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.05);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start();
          osc.stop(ctx.currentTime + 0.05);
        } catch {
          // ignore WebAudio restrictions
        }
      }
    };
    tick();
    const id = window.setInterval(tick, intervalMs);
    return () => {
      window.clearInterval(id);
      if (flashTimeout) window.clearTimeout(flashTimeout);
    };
  }, [metroOn, metroBpm, metroSound]);

  // Auto-scroll inside atril scroll container
  useEffect(() => {
    if (!autoScroll) return;
    const id = window.setInterval(() => {
      scrollContainerRef.current?.scrollBy({ top: 1, behavior: 'auto' });
    }, 55);
    return () => window.clearInterval(id);
  }, [autoScroll]);

  const handleTapTempo = () => {
    const now = performance.now();
    const recent = tapTimesRef.current.filter((t) => now - t < 2500);
    recent.push(now);
    tapTimesRef.current = recent.slice(-6);
    if (recent.length >= 2) {
      let sum = 0;
      for (let i = 1; i < recent.length; i++) sum += recent[i] - recent[i - 1];
      const computed = Math.round(60000 / (sum / (recent.length - 1)));
      if (computed >= 40 && computed <= 220) setMetroBpm(computed);
    }
  };

  const handleToggleBroadcast = async () => {
    if (isLeaderBroadcasting) {
      await stopLiveStage();
    } else {
      await broadcastLiveStage({
        songId: song.id,
        songKey: concertKey,
        songIndex: queue?.index ?? 0,
        serviceId: queue?.serviceId,
      });
      showToast('Dirigiendo en vivo: los músicos conectados verán tus cambios');
    }
  };

  const handleSaveKey = async () => {
    await updateSongKey(song.id, concertKey);
    setSemitones(0);
  };

  const handleDelete = async () => {
    if (!window.confirm(`¿Eliminar "${song.title}" del repertorio?`)) return;
    await deleteSong(song.id);
    onBack();
  };

  const buildTransposedSheetText = (targetKey: string, sourceText: string, sourceKey: string) => {
    const diff = getSemitoneDiff(sourceKey, targetKey);
    if (diff === 0) return sourceText;
    return parseAndTransposeLyrics(sourceText, diff, targetKey)
      .map((line) => line.text)
      .join('\n');
  };

  const openProposeEditSheet = () => {
    setEditProposedKey(concertKey);
    setEditRehearsalNotes(song.rehearsalNotes || '');
    setEditLyricsChords(
      semitones !== 0
        ? buildTransposedSheetText(concertKey, song.lyricsChords, song.originalKey)
        : song.lyricsChords
    );
    setEditSummaryNote(
      semitones !== 0 ? `Cambiar tonalidad de ${song.originalKey} a ${concertKey}` : ''
    );
    proposeEditSheetRef.current?.showModal();
  };

  const handleSubmitSongEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editSummaryNote.trim()) return;
    setSubmittingEdit(true);
    try {
      await proposeSongEdit({
        songId: song.id,
        proposedKey: editProposedKey,
        proposedRehearsalNotes: editRehearsalNotes,
        proposedLyricsChords: editLyricsChords,
        summaryNote: editSummaryNote,
      });
      proposeEditSheetRef.current?.close();
    } finally {
      setSubmittingEdit(false);
    }
  };

  const songMap = useMemo(() => new Map(songs.map((s) => [s.id, s])), [songs]);
  const liveSongTitle = liveSession ? songMap.get(liveSession.songId)?.title : undefined;
  const leadVocal = queue?.items[queue.index]?.leadVocal;
  const hasPrev = Boolean(queue && queue.index > 0);
  const hasNext = Boolean(queue && queue.index < queue.items.length - 1);
  const prevSongTitle = hasPrev && queue ? songMap.get(queue.items[queue.index - 1].songId)?.title : '';
  const nextSongTitle = hasNext && queue ? songMap.get(queue.items[queue.index + 1].songId)?.title : '';

  return (
    <div className="atril-shell">
      {/* Compact Atril Top Bar */}
      <header className="atril-topbar no-print">
        <button type="button" className="btn btn-sm btn-tinted" onClick={onBack}>
          <ArrowLeft size={16} /> Salir
        </button>

        <div className="row-wrap" style={{ gap: 6 }}>
          {isAdmin && (isRepertoireSong || isLeaderBroadcasting) && (
            <button
              type="button"
              className={`btn btn-sm ${isLeaderBroadcasting ? 'btn-danger' : 'btn-ok'}`}
              onClick={handleToggleBroadcast}
            >
              <Radio size={14} />
              {isLeaderBroadcasting ? 'En vivo' : 'Dirigir en vivo'}
            </button>
          )}

          {liveSession?.active && liveSession.leaderUid !== currentUser?.uid && (
            <button
              type="button"
              className={`btn btn-sm ${followingLeader ? 'btn-ok' : 'btn-soft'}`}
              onClick={() => onToggleFollowLeader(!followingLeader)}
            >
              <Radio size={14} />
              {followingLeader ? 'Siguiendo' : 'Seguir líder'}
            </button>
          )}

          <button
            type="button"
            className={`btn btn-sm btn-icon ${showAnalysis ? 'btn-soft' : 'btn-tinted'}`}
            title="Análisis de acordes y estructura"
            aria-label="Análisis de la canción"
            onClick={() => setShowAnalysis((v) => !v)}
          >
            <Sparkles size={15} />
          </button>

          {song.youtubeUrl && (
            <a
              href={song.youtubeUrl}
              target="_blank"
              rel="noreferrer"
              className="btn btn-sm btn-icon btn-tinted"
              title="Escuchar en YouTube"
              aria-label="Escuchar en YouTube"
            >
              <ExternalLink size={15} />
            </a>
          )}

          {isRepertoireSong && (
            <button
              type="button"
              className="btn btn-sm btn-soft"
              title="Proponer cambio de tono, acorde o letra al líder"
              onClick={openProposeEditSheet}
            >
              <GitPullRequest size={14} />
              <span>Proponer arreglo</span>
            </button>
          )}

          {isAdmin && onEdit && (
            <button
              type="button"
              className="btn btn-sm btn-icon btn-tinted"
              title="Editar canción"
              aria-label="Editar canción"
              onClick={() => onEdit(song)}
            >
              <Edit3 size={15} />
            </button>
          )}

          {isAdmin && (
            <button
              type="button"
              className="btn btn-sm btn-icon btn-danger"
              title="Eliminar canción"
              aria-label="Eliminar canción"
              onClick={handleDelete}
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>
      </header>

      {/* Main Full-Screen Chord Area (supports horizontal swipe for prev/next song) */}
      <div
        ref={scrollContainerRef}
        className="atril-scroll"
        onTouchStart={(e) => {
          const t = e.touches[0];
          touchStartRef.current = { x: t.clientX, y: t.clientY };
        }}
        onTouchEnd={(e) => {
          if (!touchStartRef.current || !queue || !onNavigateQueue) return;
          const t = e.changedTouches[0];
          const dx = t.clientX - touchStartRef.current.x;
          const dy = Math.abs(t.clientY - touchStartRef.current.y);
          touchStartRef.current = null;
          if (Math.abs(dx) > 75 && dy < 45) {
            if (dx < 0 && hasNext) onNavigateQueue(queue.index + 1);
            else if (dx > 0 && hasPrev) onNavigateQueue(queue.index - 1);
          }
        }}
      >
        <div className="atril-inner">
          {liveSession?.active && (
            <div className="live-bar no-print">
              <div className="row-wrap" style={{ gap: 8 }}>
                <span className="live-dot" />
                <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                  {isLeaderBroadcasting
                    ? 'Transmitiendo en vivo a los dispositivos del equipo'
                    : followingLeader
                      ? `Sincronizado con ${liveSession.leaderName} · Tono del líder ${liveSession.songKey}`
                      : `No estás siguiendo a ${liveSession.leaderName}${liveSongTitle ? `, que está en ${liveSongTitle}` : ''}`}
                </span>
              </div>
              {!isLeaderBroadcasting && !followingLeader && (
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => onToggleFollowLeader(true)}
                >
                  <Radio size={14} /> Seguir
                </button>
              )}
            </div>
          )}

          {/* Song Header */}
          <div className="row-between" style={{ alignItems: 'flex-start' }}>
            <div style={{ flex: 1, minWidth: 200 }}>
              <h1>{song.title}</h1>
              <p className="muted" style={{ margin: '3px 0 0', fontSize: '0.86rem' }}>
                {song.artist} · {song.tempo === 'rapida' ? 'Rápida' : 'Lenta'}
                {song.bpm ? ` · ${song.bpm} BPM` : ''} · Original {song.originalKey}
              </p>
            </div>
            <span className="key-badge" style={{ fontSize: '0.96rem', padding: '6px 12px' }}>
              Tono {concertKey}
            </span>
          </div>

          {/* Lead voice of this service + each singer's key (tap to switch) */}
          {Boolean(leadVocal || song.vocalists?.length) && (
            <div className="row-wrap" style={{ gap: 6 }}>
              {leadVocal && (
                <span className="pill lead-pill lead-pill-lg">
                  <Mic2 size={16} /> Voz principal: {leadVocal}
                </span>
              )}
              {(song.vocalists || []).map((v) => (
                <button
                  key={v.name}
                  type="button"
                  className={`btn btn-sm no-print ${v.key === concertKey ? 'btn-soft' : 'btn-tinted'}`}
                  aria-label={`Ver en el tono de ${v.name}: ${v.key}`}
                  onClick={() => setSemitones(getSemitoneDiff(song.originalKey, v.key))}
                >
                  {v.name} · {v.key}
                </button>
              ))}
            </div>
          )}

          {song.tags && song.tags.length > 0 && (
            <div className="row-wrap no-print" style={{ gap: 6 }}>
              {song.tags.map((tag) => (
                <span key={tag} className="pill">
                  {tag}
                </span>
              ))}
            </div>
          )}

          {/* Rehearsal Note Strip */}
          {song.rehearsalNotes?.trim() && (
            <div className="surface-tinted" style={{ fontSize: '0.86rem', padding: '10px 13px' }}>
              <strong>Nota ensayo:</strong>{' '}
              <span className="muted">{song.rehearsalNotes}</span>
            </div>
          )}

          {/* Collapsible Harmonic Analysis Drawer */}
          {showAnalysis && (
            <div className="surface-tinted stack-sm">
              <div className="row-between" style={{ fontSize: '0.82rem' }}>
                <strong>Análisis armónico</strong>
                <span className="muted">
                  ~{analysis.estimatedMinutes} min · {analysis.chordCount} acordes
                  {analysis.estimatedKey ? ` · Detectado ${analysis.estimatedKey}` : ''}
                </span>
              </div>
              {analysis.sections.length > 0 && (
                <div className="muted" style={{ fontSize: '0.8rem' }}>
                  {analysis.sections.join(' → ')}
                </div>
              )}
              {analysis.chords.length > 0 && (
                <div className="row-wrap" style={{ gap: 6 }}>
                  {analysis.chords.map((c) => (
                    <span
                      key={c}
                      className="pill"
                      style={{
                        fontFamily: 'var(--font-mono)',
                        background: 'var(--surface)',
                        color: 'var(--chord)',
                      }}
                    >
                      {renderChordToken(c, `chip-${c}`)}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Full-Bleed Chord Sheet */}
          {song.lyricsChords?.trim() ? (
            <ChordSheet lines={parsedLines} fontSize={fontSize} twoColumns={twoColumns} />
          ) : (
            <div className="surface-tinted" style={{ textAlign: 'center', padding: 28 }}>
              <p className="muted" style={{ margin: 0 }}>
                Esta canción aún no tiene letra cargada.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Thumb-Reach Bottom Stage Dock */}
      <footer className="atril-dock no-print">
        <div className="atril-dock-inner">
          <div className="dock-controls-strip">
            {/* Key Stepper */}
            <div className="row-wrap" style={{ flexWrap: 'nowrap', gap: 6 }}>
              <div className="stepper">
                <button
                  type="button"
                  aria-label="Bajar medio tono"
                  onClick={() => setSemitones((s) => s - 1)}
                >
                  <Minus size={15} />
                </button>
                <span className="stepper-val">
                  {semitones === 0 ? concertKey : `${concertKey} (${semitones > 0 ? `+${semitones}` : semitones})`}
                </span>
                <button
                  type="button"
                  aria-label="Subir medio tono"
                  onClick={() => setSemitones((s) => s + 1)}
                >
                  <Plus size={15} />
                </button>
              </div>

              {semitones !== 0 && (
                <button
                  type="button"
                  className="btn btn-sm btn-icon btn-tinted"
                  title="Volver al tono original"
                  aria-label="Tono original"
                  onClick={() => setSemitones(0)}
                >
                  <RotateCcw size={14} />
                </button>
              )}

              {isAdmin && semitones !== 0 && (
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  title="Guardar este tono en el repertorio"
                  onClick={handleSaveKey}
                >
                  <Save size={14} /> Guardar
                </button>
              )}
            </div>

            {/* Capo, Metronome, Font & Columns */}
            <div className="row-wrap" style={{ flexWrap: 'nowrap', gap: 6 }}>
              <select
                aria-label="Capo local para guitarra"
                value={capo}
                onChange={(e) => setCapo(Number(e.target.value))}
                style={{ width: 'auto', minHeight: 36, padding: '4px 10px', fontSize: '0.8rem' }}
              >
                <option value={0}>Capo 0</option>
                {[1, 2, 3, 4, 5, 6, 7].map((c) => (
                  <option key={c} value={c}>
                    Capo {c} ({transposeKey(concertKey, -c)})
                  </option>
                ))}
              </select>

              <button
                type="button"
                className={`btn btn-sm ${metroOn ? 'btn-soft' : 'btn-tinted'}`}
                onClick={() => setMetroOn((v) => !v)}
                title="Metrónomo visual"
              >
                <span className={`beat-lamp ${beatFlash ? 'flash' : ''}`} />
                <Activity size={13} /> {metroBpm}
              </button>

              <button
                type="button"
                className="btn btn-sm btn-tinted"
                onClick={handleTapTempo}
                title="Medir BPM tocando el pulso"
              >
                Tap
              </button>

              <button
                type="button"
                className="btn btn-sm btn-icon btn-tinted"
                aria-label={metroSound ? 'Silenciar click' : 'Activar click'}
                onClick={() => setMetroSound((v) => !v)}
              >
                {metroSound ? <Volume2 size={14} /> : <VolumeX size={14} />}
              </button>

              <div className="stepper">
                <button
                  type="button"
                  aria-label="Reducir letra"
                  onClick={() => setFontSize((f) => Math.max(11, f - 1))}
                >
                  A−
                </button>
                <button
                  type="button"
                  aria-label="Agrandar letra"
                  onClick={() => setFontSize((f) => Math.min(28, f + 1))}
                >
                  A+
                </button>
              </div>

              <button
                type="button"
                className={`btn btn-sm btn-icon ${twoColumns ? 'btn-soft' : 'btn-tinted'}`}
                title="Vista 2 columnas para tablet"
                aria-label="Alternar 2 columnas"
                onClick={() => setTwoColumns((v) => !v)}
              >
                <Columns2 size={15} />
              </button>

              <button
                type="button"
                className={`btn btn-sm btn-icon ${autoScroll ? 'btn-primary' : 'btn-tinted'}`}
                title="Auto-scroll"
                aria-label="Auto-scroll"
                onClick={() => setAutoScroll((v) => !v)}
              >
                {autoScroll ? <Pause size={14} /> : <Play size={14} />}
              </button>
            </div>
          </div>

          {/* Setlist Prev / Next Navigation Row */}
          {queue && onNavigateQueue && (
            <div className="row-between" style={{ gap: 8, flexWrap: 'nowrap' }}>
              <button
                type="button"
                className="btn btn-sm btn-tinted"
                disabled={!hasPrev}
                onClick={() => onNavigateQueue(queue.index - 1)}
                style={{ flex: 1, justifyContent: 'flex-start', minWidth: 0 }}
              >
                <ChevronLeft size={16} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {prevSongTitle || 'Anterior'}
                </span>
              </button>

              <span className="muted" style={{ fontSize: '0.78rem', fontWeight: 700, flexShrink: 0 }}>
                {queue.index + 1} / {queue.items.length}
              </span>

              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={!hasNext}
                onClick={() => onNavigateQueue(queue.index + 1)}
                style={{ flex: 1, justifyContent: 'flex-end', minWidth: 0 }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {nextSongTitle || 'Fin'}
                </span>
                <ChevronRight size={16} />
              </button>
            </div>
          )}
        </div>
      </footer>

      {/* Propose Song Arrangement / Chord / Lyric / Key Edit Bottom Sheet */}
      <dialog ref={proposeEditSheetRef} aria-labelledby="propose-edit-title">
        <div className="sheet-handle" />
        <form onSubmit={handleSubmitSongEdit} className="stack">
          <div className="row-between">
            <div>
              <h2 id="propose-edit-title">Proponer arreglo</h2>
              <p className="muted" style={{ margin: '2px 0 0', fontSize: '0.82rem' }}>
                {song.title} · Tono actual en repertorio: <strong>{song.originalKey}</strong>
              </p>
            </div>
            <button
              type="button"
              className="btn btn-sm btn-icon btn-tinted"
              aria-label="Cerrar"
              onClick={() => proposeEditSheetRef.current?.close()}
            >
              <X size={16} />
            </button>
          </div>

          <div className="field">
            <label htmlFor="se-summary">¿Qué cambio propones? *</label>
            <input
              id="se-summary"
              type="text"
              required
              placeholder="Ej. Subir a La (A), corregir acorde del puente o ajustar letra"
              value={editSummaryNote}
              onChange={(e) => setEditSummaryNote(e.target.value)}
            />
          </div>

          <div className="grid-2">
            <div className="field">
              <label htmlFor="se-key">Tonalidad propuesta</label>
              <select
                id="se-key"
                value={editProposedKey}
                onChange={(e) => {
                  const nextKey = e.target.value;
                  setEditProposedKey(nextKey);
                }}
              >
                {MUSICAL_KEYS.map((k) => (
                  <option key={k} value={k}>
                    {k} {k === song.originalKey ? '(actual)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="se-rnotes">Nota de arreglo / ensayo (opcional)</label>
              <input
                id="se-rnotes"
                type="text"
                placeholder="Ej. Bajo entra en C# en el coro"
                value={editRehearsalNotes}
                onChange={(e) => setEditRehearsalNotes(e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <div className="row-between" style={{ gap: 6, flexWrap: 'wrap' }}>
              <label htmlFor="se-lyrics">Letra y acordes propuestos</label>
              <div className="row-wrap" style={{ gap: 6 }}>
                {editProposedKey !== song.originalKey && (
                  <button
                    type="button"
                    className="btn btn-sm btn-tinted"
                    onClick={() =>
                      setEditLyricsChords(
                        buildTransposedSheetText(editProposedKey, song.lyricsChords, song.originalKey)
                      )
                    }
                  >
                    Transponer acordes a {editProposedKey}
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm btn-soft"
                  disabled={!editLyricsChords.trim()}
                  onClick={() => {
                    const { cleaned } = cleanPastedChordSheet(editLyricsChords);
                    setEditLyricsChords(cleaned);
                  }}
                >
                  <Wand2 size={13} /> Limpiar formato
                </button>
              </div>
            </div>
            <textarea
              id="se-lyrics"
              className="mono-input"
              rows={9}
              value={editLyricsChords}
              onChange={(e) => setEditLyricsChords(e.target.value)}
            />
          </div>

          <p className="muted" style={{ margin: 0, fontSize: '0.78rem' }}>
            El líder revisará tu propuesta. Al aceptarla, el cambio se actualizará automáticamente en el repertorio y en todos los dispositivos.
          </p>

          <button type="submit" className="btn btn-primary btn-block" disabled={submittingEdit}>
            <GitPullRequest size={16} />
            {submittingEdit ? 'Enviando propuesta...' : 'Enviar arreglo al líder'}
          </button>
        </form>
      </dialog>
    </div>
  );
}
