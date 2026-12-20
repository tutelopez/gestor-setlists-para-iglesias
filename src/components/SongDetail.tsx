import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Edit3,
  ExternalLink,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  analyzeSong,
  getSemitoneDiff,
  parseAndTransposeLyrics,
  transposeKey,
} from '../lib/chords';
import type { Song } from '../types';

interface SongDetailProps {
  song: Song;
  initialKey?: string;
  onBack: () => void;
  onEdit?: (song: Song) => void;
}

export function SongDetail({ song, initialKey, onBack, onEdit }: SongDetailProps) {
  const { currentUser, updateSongKey, deleteSong } = useApp();
  const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'superadmin';

  const [semitones, setSemitones] = useState<number>(() =>
    initialKey ? getSemitoneDiff(song.originalKey, initialKey) : 0
  );
  const [fontSize, setFontSize] = useState<number>(15);
  const [autoScroll, setAutoScroll] = useState(false);
  const [showAnalysis, setShowAnalysis] = useState(true);

  const currentKey = useMemo(
    () => transposeKey(song.originalKey, semitones),
    [song.originalKey, semitones]
  );

  const parsedLines = useMemo(
    () => parseAndTransposeLyrics(song.lyricsChords, semitones, currentKey),
    [song.lyricsChords, semitones, currentKey]
  );

  const analysis = useMemo(() => analyzeSong(song.lyricsChords), [song.lyricsChords]);

  useEffect(() => {
    if (!autoScroll) return;
    const id = window.setInterval(() => {
      window.scrollBy({ top: 1, behavior: 'auto' });
    }, 55);
    return () => window.clearInterval(id);
  }, [autoScroll]);

  const handleSaveKey = async () => {
    await updateSongKey(song.id, currentKey);
    setSemitones(0);
  };

  const handleDelete = async () => {
    if (!window.confirm(`¿Eliminar "${song.title}" del repertorio?`)) return;
    await deleteSong(song.id);
    onBack();
  };

  return (
    <div className="stack">
      <div className="row-between no-print">
        <button type="button" className="btn btn-sm" onClick={onBack}>
          <ArrowLeft size={16} /> Volver
        </button>
        <div className="row-wrap">
          {song.youtubeUrl && (
            <a href={song.youtubeUrl} target="_blank" rel="noreferrer" className="btn btn-sm btn-soft">
              <ExternalLink size={15} /> Escuchar en YouTube
            </a>
          )}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShowAnalysis((v) => !v)}
          >
            <Sparkles size={15} /> {showAnalysis ? 'Ocultar análisis' : 'Analizar canción'}
          </button>
          {isAdmin && onEdit && (
            <button type="button" className="btn btn-sm" onClick={() => onEdit(song)}>
              <Edit3 size={15} /> Editar
            </button>
          )}
          {isAdmin && (
            <button type="button" className="btn btn-sm btn-danger" onClick={handleDelete}>
              <Trash2 size={15} />
            </button>
          )}
        </div>
      </div>

      <div className="card stack">
        <div>
          <h2>{song.title}</h2>
          <p className="muted" style={{ margin: '6px 0 0' }}>
            {song.artist} · {song.tempo === 'rapida' ? 'Rápida' : 'Lenta'}
            {song.bpm ? ` · ${song.bpm} BPM` : ''} · Tono original: <strong>{song.originalKey}</strong>
          </p>
          <p className="muted" style={{ margin: '2px 0 0', fontSize: '0.84rem' }}>
            Última vez: {song.lastPlayedAt || 'Nunca'} · Tocada {song.timesPlayed} vez/veces
          </p>
        </div>

        {/* Live Transposer Toolbar (CifraClub style) */}
        <div className="chord-toolbar no-print">
          <div className="row-wrap">
            <span className="pill pill-accent" style={{ fontSize: '0.95rem', padding: '6px 12px' }}>
              Tono: {currentKey}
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
            <span className="muted" style={{ fontSize: '0.84rem' }}>
              {semitones > 0 ? `+${semitones}` : semitones} semitonos
            </span>
          </div>

          <div className="row-wrap">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setFontSize((f) => Math.max(10, f - 2))}
            >
              A−
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setFontSize((f) => Math.min(26, f + 2))}
            >
              A+
            </button>
            <button
              type="button"
              className={`btn btn-sm ${autoScroll ? 'btn-primary' : ''}`}
              onClick={() => setAutoScroll((v) => !v)}
            >
              {autoScroll ? <Pause size={14} /> : <Play size={14} />}
              {autoScroll ? 'Pausar scroll' : 'Auto-scroll'}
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
            {analysis.chords.length > 0 ? (
              <div className="row-wrap" style={{ gap: 6 }}>
                <span className="muted" style={{ fontSize: '0.82rem' }}>Acordes:</span>
                {analysis.chords.map((c) => (
                  <span key={c} className="pill" style={{ fontFamily: 'var(--font-mono)', color: 'var(--chord)' }}>
                    {c}
                  </span>
                ))}
              </div>
            ) : (
              <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
                No se detectaron acordes todavía. Agrega líneas de acordes sobre la letra (ej. G Em7 C D) o formato ChordPro ([G]Letra).
              </p>
            )}
          </div>
        )}

        {/* Lyrics & Chords */}
        {song.lyricsChords?.trim() ? (
          <pre className="chord-sheet" style={{ fontSize }}>
            {parsedLines.map((line, idx) => (
              <div
                key={idx}
                className={
                  line.type === 'chord'
                    ? 'chord-line'
                    : line.type === 'section'
                      ? 'section-line'
                      : 'lyric-line'
                }
              >
                {line.text || ' '}
              </div>
            ))}
          </pre>
        ) : (
          <div className="card" style={{ textAlign: 'center', padding: 24 }}>
            <p className="muted" style={{ margin: 0 }}>
              Esta canción aún no tiene letra. Un administrador puede editarla y pegar la letra con acordes.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
