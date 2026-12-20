import React, { useMemo, useRef, useState } from 'react';
import { ExternalLink, Plus, Search, Sparkles, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { analyzeSong, searchFreeLyricsApi, type ExternalLyricsResult } from '../lib/chords';
import { MUSICAL_KEYS, type Song, type SongTempo } from '../types';

interface SongsViewProps {
  onOpenSong: (song: Song) => void;
  editingSongExternal?: Song | null;
  onClearEditingExternal?: () => void;
}

export function SongsView({ onOpenSong, editingSongExternal, onClearEditingExternal }: SongsViewProps) {
  const { currentUser, songs, saveSong } = useApp();
  const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'superadmin';

  const [query, setQuery] = useState('');
  const [tempoFilter, setTempoFilter] = useState<'all' | SongTempo>('all');
  const [sortBy, setSortBy] = useState<'az' | 'least'>('az');

  // Native <dialog> ref
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [editId, setEditId] = useState<string | undefined>(undefined);
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [originalKey, setOriginalKey] = useState('G');
  const [tempo, setTempo] = useState<SongTempo>('lenta');
  const [bpm, setBpm] = useState('');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [lyricsChords, setLyricsChords] = useState('');

  // Free Lyrics API search (LRCLIB)
  const [apiQuery, setApiQuery] = useState('');
  const [apiResults, setApiResults] = useState<ExternalLyricsResult[]>([]);
  const [apiLoading, setApiLoading] = useState(false);
  const [apiError, setApiError] = useState('');

  const openModal = (song?: Song) => {
    if (song) {
      setEditId(song.id);
      setTitle(song.title);
      setArtist(song.artist);
      setOriginalKey(song.originalKey);
      setTempo(song.tempo);
      setBpm(song.bpm ? String(song.bpm) : '');
      setYoutubeUrl(song.youtubeUrl || '');
      setLyricsChords(song.lyricsChords);
    } else {
      setEditId(undefined);
      setTitle('');
      setArtist('');
      setOriginalKey('G');
      setTempo('lenta');
      setBpm('');
      setYoutubeUrl('');
      setLyricsChords('');
    }
    setApiResults([]);
    setApiError('');
    dialogRef.current?.showModal();
  };

  React.useEffect(() => {
    if (editingSongExternal) {
      openModal(editingSongExternal);
      onClearEditingExternal?.();
    }
  }, [editingSongExternal]);

  const closeModal = () => {
    dialogRef.current?.close();
  };

  const liveAnalysis = useMemo(() => analyzeSong(lyricsChords), [lyricsChords]);

  const filteredSongs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return songs
      .filter((s) => {
        if (tempoFilter !== 'all' && s.tempo !== tempoFilter) return false;
        if (!q) return true;
        return (
          s.title.toLowerCase().includes(q) ||
          s.artist.toLowerCase().includes(q) ||
          s.originalKey.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'least') {
          return a.timesPlayed - b.timesPlayed || a.title.localeCompare(b.title);
        }
        return a.title.localeCompare(b.title);
      });
  }, [songs, query, tempoFilter, sortBy]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await saveSong({
      id: editId,
      title,
      artist: artist || 'Desconocido',
      originalKey,
      tempo,
      bpm: bpm ? Number(bpm) : undefined,
      youtubeUrl,
      lyricsChords,
    });
    closeModal();
  };

  const handleSearchLyrics = async () => {
    if (!apiQuery.trim()) return;
    setApiLoading(true);
    setApiError('');
    try {
      const results = await searchFreeLyricsApi(apiQuery);
      setApiResults(results);
      if (results.length === 0) {
        setApiError('No se encontraron letras para esa búsqueda. Prueba con otro título o artista.');
      }
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Error buscando letras.');
    } finally {
      setApiLoading(false);
    }
  };

  return (
    <div className="stack">
      <div className="row-between">
        <h2>Repertorio de Canciones ({filteredSongs.length})</h2>
        {isAdmin && (
          <button type="button" className="btn btn-primary" onClick={() => openModal()}>
            <Plus size={16} /> Cargar nueva canción
          </button>
        )}
      </div>

      {/* Search & Filters (semantic <search>) */}
      <search className="card">
        <div className="grid-3">
          <div className="field">
            <label htmlFor="song-search">Buscar canción o artista</label>
            <input
              id="song-search"
              type="search"
              autoCorrect="off"
              spellCheck={false}
              placeholder="Ej. Cuan grande, Barak, G..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="tempo-filter">Tipo</label>
            <select
              id="tempo-filter"
              value={tempoFilter}
              onChange={(e) => setTempoFilter(e.target.value as 'all' | SongTempo)}
            >
              <option value="all">Todas ({songs.length})</option>
              <option value="lenta">Lentas ({songs.filter((s) => s.tempo === 'lenta').length})</option>
              <option value="rapida">Rápidas ({songs.filter((s) => s.tempo === 'rapida').length})</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor="sort-by">Ordenar por</label>
            <select
              id="sort-by"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'az' | 'least')}
            >
              <option value="az">A–Z</option>
              <option value="least">Menos tocadas primero</option>
            </select>
          </div>
        </div>
      </search>

      {/* Song Rows */}
      <div className="stack" style={{ gap: 8 }}>
        {filteredSongs.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: 28 }}>
            <p className="muted" style={{ margin: 0 }}>
              No hay canciones que coincidan con tu búsqueda.
            </p>
          </div>
        ) : (
          filteredSongs.map((song) => (
            <div key={song.id} className="song-row" onClick={() => onOpenSong(song)}>
              <div className="song-row-main">
                <div className="song-row-title">{song.title}</div>
                <div className="song-row-meta">
                  {song.artist}
                  {!song.lyricsChords?.trim() && ' · sin letra aún'}
                </div>
              </div>
              <div className="song-row-right">
                <span className="pill">{song.tempo === 'rapida' ? 'Rápida' : 'Lenta'}</span>
                <span className="pill pill-accent">{song.originalKey}</span>
                {song.youtubeUrl && (
                  <a
                    href={song.youtubeUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-sm"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <ExternalLink size={14} /> Escuchar
                  </a>
                )}
                <span className={`pill ${song.timesPlayed === 0 ? 'pill-ok' : ''}`}>
                  {song.timesPlayed === 0 ? 'Nunca' : `${song.timesPlayed}×`}
                </span>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Native <dialog> for Create / Edit Song with Live Analyzer & Free Lyrics API */}
      <dialog ref={dialogRef} aria-labelledby="song-modal-title">
        <div className="stack">
          <div className="row-between">
            <h1 id="song-modal-title" style={{ fontSize: '1.35rem' }}>
              {editId ? 'Editar canción' : 'Cargar y analizar canción'}
            </h1>
            <button type="button" className="btn btn-sm btn-icon" aria-label="Cerrar" onClick={closeModal}>
              <X size={16} />
            </button>
          </div>

          {/* Free external lyrics search (LRCLIB) */}
          <div className="card" style={{ background: 'var(--surface-2)', padding: 12 }}>
            <div style={{ fontSize: '0.84rem', fontWeight: 700, marginBottom: 6 }}>
              <Search size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
              Buscador gratis de letras (API abierta LRCLIB)
            </div>
            <div className="row-wrap">
              <input
                type="search"
                placeholder="Buscar letra por título o artista..."
                value={apiQuery}
                onChange={(e) => setApiQuery(e.target.value)}
                style={{ flex: 1, minHeight: 40 }}
              />
              <button
                type="button"
                className="btn btn-sm btn-soft"
                disabled={apiLoading}
                onClick={handleSearchLyrics}
              >
                {apiLoading ? 'Buscando...' : 'Buscar letra'}
              </button>
            </div>
            {apiError && <p className="muted" style={{ margin: '6px 0 0', fontSize: '0.82rem' }}>{apiError}</p>}
            {apiResults.length > 0 && (
              <div className="stack" style={{ gap: 6, marginTop: 8, maxHeight: 160, overflowY: 'auto' }}>
                {apiResults.map((res) => (
                  <button
                    key={res.id}
                    type="button"
                    className="btn btn-sm"
                    style={{ justifyContent: 'space-between', textAlign: 'left' }}
                    onClick={() => {
                      setTitle(res.trackName);
                      setArtist(res.artistName);
                      setLyricsChords(res.plainLyrics || '');
                      setApiResults([]);
                    }}
                  >
                    <span>
                      <strong>{res.trackName}</strong> · {res.artistName}
                    </span>
                    <span className="pill pill-accent">Importar letra</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <form onSubmit={handleSave} className="stack">
            <div className="grid-2">
              <div className="field">
                <label htmlFor="s-title">Título *</label>
                <input
                  id="s-title"
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ej. Cuan Grande Es Dios"
                />
              </div>
              <div className="field">
                <label htmlFor="s-artist">Artista / Ministerio</label>
                <input
                  id="s-artist"
                  type="text"
                  value={artist}
                  onChange={(e) => setArtist(e.target.value)}
                  placeholder="Ej. En Espíritu y En Verdad"
                />
              </div>
            </div>

            <div className="grid-3">
              <div className="field">
                <label htmlFor="s-key">Tonalidad original</label>
                <select id="s-key" value={originalKey} onChange={(e) => setOriginalKey(e.target.value)}>
                  {MUSICAL_KEYS.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="s-tempo">Ritmo</label>
                <select id="s-tempo" value={tempo} onChange={(e) => setTempo(e.target.value as SongTempo)}>
                  <option value="lenta">Lenta</option>
                  <option value="rapida">Rápida</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="s-bpm">BPM (opcional)</label>
                <input
                  id="s-bpm"
                  type="number"
                  min={40}
                  max={220}
                  placeholder="Ej. 74"
                  value={bpm}
                  onChange={(e) => setBpm(e.target.value)}
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="s-yt">Enlace de YouTube (opcional)</label>
              <input
                id="s-yt"
                type="url"
                placeholder="https://youtube.com/..."
                value={youtubeUrl}
                onChange={(e) => setYoutubeUrl(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="s-lyrics">Letra y acordes (formato CifraClub o ChordPro)</label>
              <textarea
                id="s-lyrics"
                className="mono-input"
                rows={10}
                placeholder={`[Coro]\nG              Em7\nCuán grande es Dios, cántale cuán grande es Dios`}
                value={lyricsChords}
                onChange={(e) => setLyricsChords(e.target.value)}
              />
            </div>

            {/* Live Analyzer preview inside modal */}
            {lyricsChords.trim() && (
              <div className="analysis-box stack" style={{ gap: 6 }}>
                <div className="row-between">
                  <strong style={{ fontSize: '0.86rem' }}>
                    <Sparkles size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                    Análisis en tiempo real
                  </strong>
                  {liveAnalysis.estimatedKey && liveAnalysis.estimatedKey !== originalKey && (
                    <button
                      type="button"
                      className="btn btn-sm btn-soft"
                      onClick={() => setOriginalKey(liveAnalysis.estimatedKey!)}
                    >
                      Usar tono detectado ({liveAnalysis.estimatedKey})
                    </button>
                  )}
                </div>
                <div className="row-wrap" style={{ fontSize: '0.82rem' }}>
                  <span className="pill">{liveAnalysis.chordCount} acordes únicos</span>
                  {liveAnalysis.estimatedKey && (
                    <span className="pill pill-accent">Tono estimado: {liveAnalysis.estimatedKey}</span>
                  )}
                  <span className="pill">~{liveAnalysis.estimatedMinutes} min</span>
                </div>
              </div>
            )}

            <div className="row-between" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn" onClick={closeModal}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary">
                Guardar canción
              </button>
            </div>
          </form>
        </div>
      </dialog>
    </div>
  );
}
