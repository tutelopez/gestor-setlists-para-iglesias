import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Edit3,
  ExternalLink,
  Maximize2,
  Minimize2,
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
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  analyzeSong,
  getSemitoneDiff,
  parseAndTransposeLyrics,
  transposeKey,
} from '../lib/chords';
import type { ServiceSongItem, Song } from '../types';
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
  initialStageMode = false,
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
    showToast,
  } = useApp();
  const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'superadmin';

  const [semitones, setSemitones] = useState<number>(() =>
    initialKey ? getSemitoneDiff(song.originalKey, initialKey) : 0
  );
  const [capo, setCapo] = useState<number>(0);
  const [fontSize, setFontSize] = useState<number>(initialStageMode ? 18 : 15);
  const [autoScroll, setAutoScroll] = useState(false);
  const [showAnalysis, setShowAnalysis] = useState(!initialStageMode);
  const [stageMode, setStageMode] = useState(initialStageMode);
  const [twoColumns, setTwoColumns] = useState(false);

  // Visual Metronome + Tap Tempo
  const [metroBpm, setMetroBpm] = useState<number>(song.bpm || (song.tempo === 'rapida' ? 124 : 72));
  const [metroOn, setMetroOn] = useState(false);
  const [metroSound, setMetroSound] = useState(false);
  const [beatFlash, setBeatFlash] = useState(false);
  const tapTimesRef = useRef<number[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    setMetroBpm(song.bpm || (song.tempo === 'rapida' ? 124 : 72));
  }, [song.id, song.bpm, song.tempo]);

  useEffect(() => {
    if (!metroOn) {
      setBeatFlash(false);
      return;
    }
    const intervalMs = Math.max(250, Math.round(60000 / Math.max(40, Math.min(220, metroBpm))));
    let flashTimeout: number | undefined;
    const tick = () => {
      setBeatFlash(true);
      flashTimeout = window.setTimeout(() => setBeatFlash(false), 110);
      if (metroSound) {
        try {
          if (!audioCtxRef.current) audioCtxRef.current = new AudioContext();
          const ctx = audioCtxRef.current;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.frequency.value = 960;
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

  const handleTapTempo = () => {
    const now = performance.now();
    const recent = tapTimesRef.current.filter((t) => now - t < 2500);
    recent.push(now);
    tapTimesRef.current = recent.slice(-6);
    if (recent.length >= 2) {
      let sum = 0;
      for (let i = 1; i < recent.length; i++) sum += recent[i] - recent[i - 1];
      const avg = sum / (recent.length - 1);
      const computed = Math.round(60000 / avg);
      if (computed >= 40 && computed <= 220) setMetroBpm(computed);
    }
  };

  // Sync semitones whenever song or initialKey changes (e.g. from setlist nav or leader sync)
  useEffect(() => {
    setSemitones(initialKey ? getSemitoneDiff(song.originalKey, initialKey) : 0);
  }, [song.id, song.originalKey, initialKey]);

  const isLeaderBroadcasting = Boolean(
    liveSession?.active && liveSession.leaderUid === currentUser?.uid
  );

  // Concert key (what the band plays) vs Capo chord shape (for guitarists locally)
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

  // Whenever the leader is actively broadcasting and changes song or key, push update to Firestore!
  useEffect(() => {
    if (!isLeaderBroadcasting) return;
    void broadcastLiveStage({
      songId: song.id,
      songKey: concertKey,
      songIndex: queue?.index ?? 0,
      serviceId: queue?.serviceId,
    });
  }, [isLeaderBroadcasting, song.id, concertKey, queue?.index, queue?.serviceId]);

  useEffect(() => {
    if (!autoScroll) return;
    const id = window.setInterval(() => {
      window.scrollBy({ top: 1, behavior: 'auto' });
    }, 55);
    return () => window.clearInterval(id);
  }, [autoScroll]);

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
      setStageMode(true);
      setShowAnalysis(false);
      showToast('Modo Escenario EN VIVO activado · Los dispositivos sincronizados te seguirán');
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

  const songMap = useMemo(() => new Map(songs.map((s) => [s.id, s])), [songs]);
  const hasPrev = Boolean(queue && queue.index > 0);
  const hasNext = Boolean(queue && queue.index < queue.items.length - 1);
  const prevSongTitle = hasPrev && queue ? songMap.get(queue.items[queue.index - 1].songId)?.title : '';
  const nextSongTitle = hasNext && queue ? songMap.get(queue.items[queue.index + 1].songId)?.title : '';

  const content = (
    <div className="stack">
      <div className="row-between no-print">
        <div className="row-wrap">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              if (stageMode) setStageMode(false);
              else onBack();
            }}
          >
            <ArrowLeft size={16} /> {stageMode ? 'Salir de Escenario' : 'Volver'}
          </button>
          <button
            type="button"
            className={`btn btn-sm ${stageMode ? 'btn-primary' : 'btn-soft'}`}
            onClick={() => {
              const next = !stageMode;
              setStageMode(next);
              if (next) {
                setShowAnalysis(false);
                setFontSize((f) => Math.max(f, 18));
              }
            }}
          >
            {stageMode ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            {stageMode ? 'Vista normal' : 'Modo Escenario'}
          </button>
        </div>

        <div className="row-wrap">
          {isAdmin && (
            <button
              type="button"
              className={`btn btn-sm ${isLeaderBroadcasting ? 'btn-danger' : 'btn-ok'}`}
              onClick={handleToggleBroadcast}
            >
              <Radio size={15} />
              {isLeaderBroadcasting ? 'Detener EN VIVO' : 'Dirigir EN VIVO'}
            </button>
          )}

          {liveSession?.active && liveSession.leaderUid !== currentUser?.uid && (
            <button
              type="button"
              className={`btn btn-sm ${followingLeader ? 'btn-ok' : 'btn-soft'}`}
              onClick={() => onToggleFollowLeader(!followingLeader)}
            >
              <Radio size={15} />
              {followingLeader ? `Siguiendo a ${liveSession.leaderName}` : 'Seguir al líder'}
            </button>
          )}

          {!stageMode && song.youtubeUrl && (
            <a href={song.youtubeUrl} target="_blank" rel="noreferrer" className="btn btn-sm btn-soft">
              <ExternalLink size={15} /> YouTube
            </a>
          )}
          {!stageMode && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setShowAnalysis((v) => !v)}
            >
              <Sparkles size={15} /> {showAnalysis ? 'Ocultar análisis' : 'Analizar'}
            </button>
          )}
          {!stageMode && isAdmin && onEdit && (
            <button type="button" className="btn btn-sm" onClick={() => onEdit(song)}>
              <Edit3 size={15} /> Editar
            </button>
          )}
          {!stageMode && isAdmin && (
            <button type="button" className="btn btn-sm btn-danger" onClick={handleDelete}>
              <Trash2 size={15} />
            </button>
          )}
        </div>
      </div>

      {/* Live status pill when broadcasting or following */}
      {(isLeaderBroadcasting || (followingLeader && liveSession?.active)) && (
        <div className="live-banner no-print" style={{ marginBottom: 0 }}>
          <div className="row-wrap">
            <span className="live-dot" />
            <strong>
              {isLeaderBroadcasting
                ? 'ESTÁS DIRIGIENDO EN VIVO — Al cambiar de canción o tono, todos los dispositivos conectados se sincronizan automáticamente.'
                : `SINCRONIZADO EN VIVO con ${liveSession?.leaderName} · Tono de banda: ${concertKey}`}
            </strong>
          </div>
        </div>
      )}

      <div className="card stack">
        <div>
          <div className="row-between">
            <h2>{song.title}</h2>
            {queue && (
              <span className="pill pill-accent">
                Canción {queue.index + 1} de {queue.items.length}
              </span>
            )}
          </div>
          <p className="muted" style={{ margin: '6px 0 0' }}>
            {song.artist} · {song.tempo === 'rapida' ? 'Rápida' : 'Lenta'}
            {song.bpm ? ` · ${song.bpm} BPM` : ''} · Tono original: <strong>{song.originalKey}</strong>
          </p>
          {!stageMode && (
            <p className="muted" style={{ margin: '2px 0 0', fontSize: '0.84rem' }}>
              Última vez: {song.lastPlayedAt || 'Nunca'} · Tocada {song.timesPlayed} vez/veces
            </p>
          )}
        </div>

        {/* Live Transposer & Capo Toolbar */}
        <div className="chord-toolbar no-print">
          <div className="row-wrap">
            <span className="pill pill-accent" style={{ fontSize: '0.95rem', padding: '6px 12px' }}>
              Tono: {concertKey}
            </span>
            <button
              type="button"
              className="btn btn-sm btn-icon"
              aria-label="Bajar medio tono"
              onClick={() => setSemitones((s) => s - 1)}
            >
              <Minus size={16} />
            </button>
            <button
              type="button"
              className="btn btn-sm btn-icon"
              aria-label="Subir medio tono"
              onClick={() => setSemitones((s) => s + 1)}
            >
              <Plus size={16} />
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={semitones === 0}
              onClick={() => setSemitones(0)}
            >
              <RotateCcw size={14} /> Original
            </button>
            {isAdmin && semitones !== 0 && (
              <button type="button" className="btn btn-sm btn-primary" onClick={handleSaveKey}>
                <Save size={14} /> Guardar tono
              </button>
            )}
            <label className="row-wrap" style={{ gap: 5, fontSize: '0.84rem' }}>
              <span className="muted">Capo:</span>
              <select
                aria-label="Seleccionar capo local para guitarra"
                value={capo}
                onChange={(e) => setCapo(Number(e.target.value))}
                style={{ width: 'auto', minHeight: 36, padding: '2px 8px' }}
              >
                <option value={0}>Sin capo</option>
                {[1, 2, 3, 4, 5, 6, 7].map((c) => (
                  <option key={c} value={c}>
                    Traste {c} ({transposeKey(concertKey, -c)})
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="row-wrap">
            {/* Visual Metronome + Tap Tempo */}
            <div className="metronome-bar">
              <span className={`beat-lamp ${beatFlash ? 'flash' : ''}`} aria-hidden="true" />
              <button
                type="button"
                className={`btn btn-sm ${metroOn ? 'btn-primary' : ''}`}
                onClick={() => setMetroOn((v) => !v)}
                title="Activar metrónomo visual"
              >
                <Activity size={14} /> {metroBpm} BPM
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleTapTempo}
                title="Toca varias veces al pulso para medir el BPM"
              >
                Tap
              </button>
              <button
                type="button"
                className="btn btn-sm btn-icon"
                aria-label={metroSound ? 'Silenciar metrónomo' : 'Activar sonido del metrónomo'}
                title={metroSound ? 'Click con sonido' : 'Solo visual (sin sonido)'}
                onClick={() => setMetroSound((v) => !v)}
              >
                {metroSound ? <Volume2 size={14} /> : <VolumeX size={14} />}
              </button>
            </div>

            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setFontSize((f) => Math.max(11, f - 2))}
            >
              A−
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setFontSize((f) => Math.min(28, f + 2))}
            >
              A+
            </button>
            <button
              type="button"
              className={`btn btn-sm ${twoColumns ? 'btn-primary' : ''}`}
              onClick={() => setTwoColumns((v) => !v)}
              title="Ver en 2 columnas (ideal para tablet / iPad en atril)"
            >
              {twoColumns ? '2 col' : '1 col'}
            </button>
            <button
              type="button"
              className={`btn btn-sm ${autoScroll ? 'btn-primary' : ''}`}
              onClick={() => setAutoScroll((v) => !v)}
            >
              {autoScroll ? <Pause size={14} /> : <Play size={14} />}
              {autoScroll ? 'Pausar' : 'Auto-scroll'}
            </button>
          </div>
        </div>

        {/* Song Analysis Panel */}
        {showAnalysis && (
          <div className="analysis-box stack" style={{ gap: 8 }}>
            <div className="row-between">
              <strong style={{ fontSize: '0.92rem' }}>
                <Sparkles size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                Análisis automático de la canción
              </strong>
              <span className="muted" style={{ fontSize: '0.82rem' }}>
                Duración aprox.: ~{analysis.estimatedMinutes} min · {analysis.chordCount} acordes únicos
              </span>
            </div>
            <div className="row-wrap">
              {analysis.estimatedKey && (
                <span className="pill pill-accent">Tonalidad detectada: {analysis.estimatedKey}</span>
              )}
              {analysis.sections.length > 0 && (
                <span className="pill">Estructura: {analysis.sections.join(' → ')}</span>
              )}
            </div>
            {analysis.chords.length > 0 && (
              <div className="row-wrap" style={{ gap: 6 }}>
                <span className="muted" style={{ fontSize: '0.82rem' }}>Acordes:</span>
                {analysis.chords.map((c) => (
                  <span key={c} className="pill" style={{ fontFamily: 'var(--font-mono)', color: 'var(--chord)' }}>
                    {renderChordToken(c, `chip-${c}`)}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Rehearsal Notes */}
        {song.rehearsalNotes?.trim() && (
          <div className="rehearsal-box">
            <strong>Notas del ensayo / banda:</strong> {song.rehearsalNotes}
          </div>
        )}

        {/* Lyrics & Chords */}
        {song.lyricsChords?.trim() ? (
          <ChordSheet lines={parsedLines} fontSize={fontSize} twoColumns={twoColumns} />
        ) : (
          <div className="card" style={{ textAlign: 'center', padding: 24 }}>
            <p className="muted" style={{ margin: 0 }}>
              Esta canción aún no tiene letra. Un administrador puede editarla y pegar la letra con acordes.
            </p>
          </div>
        )}
      </div>

      {/* Bottom Sticky Setlist Navigation Bar */}
      {queue && onNavigateQueue && (
        <div className="stage-nav-bar no-print">
          <div className="stage-nav-inner">
            <button
              type="button"
              className="btn"
              disabled={!hasPrev}
              onClick={() => onNavigateQueue(queue.index - 1)}
            >
              <ChevronLeft size={18} />
              <span>{prevSongTitle ? `Anterior: ${prevSongTitle}` : 'Anterior'}</span>
            </button>
            <span className="pill pill-accent">
              {queue.index + 1} / {queue.items.length}
            </span>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!hasNext}
              onClick={() => onNavigateQueue(queue.index + 1)}
            >
              <span>{nextSongTitle ? `Siguiente: ${nextSongTitle}` : 'Fin del setlist'}</span>
              <ChevronRight size={18} />
            </button>
          </div>
        </div>
      )}
    </div>
  );

  if (stageMode) {
    return (
      <div className="stage-mode">
        <div className="stage-mode-inner">{content}</div>
      </div>
    );
  }

  return content;
}
