import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Edit3,
  ExternalLink,
  FileUp,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  analyzeSong,
  cleanPastedChordSheet,
  searchFreeLyricsApi,
  searchFreeMetadataApi,
  type ExternalLyricsResult,
  type ExternalMetadataResult,
} from '../lib/chords';
import { MUSICAL_KEYS, type Song, type SongTempo } from '../types';

interface SongsViewProps {
  onOpenSong: (song: Song) => void;
  editingSongExternal?: Song | null;
  onClearEditingExternal?: () => void;
}

export function SongsView({
  onOpenSong,
  editingSongExternal,
  onClearEditingExternal,
}: SongsViewProps) {
  const { currentUser, songs, saveSong, deleteSong, showToast } = useApp();
  const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'superadmin';

  const [query, setQuery] = useState('');
  const [tempoFilter, setTempoFilter] = useState<'all' | SongTempo>('all');
  const [sortBy, setSortBy] = useState<'az' | 'least'>('az');

  // Bottom sheet <dialog>
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [editId, setEditId] = useState<string | undefined>(undefined);
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [originalKey, setOriginalKey] = useState('G');
  const [tempo, setTempo] = useState<SongTempo>('lenta');
  const [bpm, setBpm] = useState('');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [rehearsalNotes, setRehearsalNotes] = useState('');
  const [lyricsChords, setLyricsChords] = useState('');

  // Free APIs search (LRCLIB + iTunes)
  const [apiQuery, setApiQuery] = useState('');
  const [apiMode, setApiMode] = useState<'lyrics' | 'metadata'>('lyrics');
  const [lyricsResults, setLyricsResults] = useState<ExternalLyricsResult[]>([]);
  const [metaResults, setMetaResults] = useState<ExternalMetadataResult[]>([]);
  const [apiLoading, setApiLoading] = useState(false);
  const [apiError, setApiError] = useState('');

  const openModal = (song?: Song, defaultTempo?: SongTempo) => {
    if (song) {
      setEditId(song.id);
      setTitle(song.title);
      setArtist(song.artist);
      setOriginalKey(song.originalKey);
      setTempo(song.tempo);
      setBpm(song.bpm ? String(song.bpm) : '');
      setYoutubeUrl(song.youtubeUrl || '');
      setRehearsalNotes(song.rehearsalNotes || '');
      setLyricsChords(song.lyricsChords);
    } else {
      setEditId(undefined);
      setTitle('');
      setArtist('');
      setOriginalKey('G');
      setTempo(defaultTempo || (tempoFilter === 'rapida' ? 'rapida' : 'lenta'));
      setBpm('');
      setYoutubeUrl('');
      setRehearsalNotes('');
      setLyricsChords('');
    }
    setLyricsResults([]);
    setMetaResults([]);
    setApiError('');
    dialogRef.current?.showModal();
  };

  React.useEffect(() => {
    if (editingSongExternal) {
      openModal(editingSongExternal);
      onClearEditingExternal?.();
    }
  }, [editingSongExternal]);

  const closeModal = () => dialogRef.current?.close();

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

  const fastSongs = useMemo(
    () => filteredSongs.filter((s) => s.tempo === 'rapida'),
    [filteredSongs]
  );
  const slowSongs = useMemo(
    () => filteredSongs.filter((s) => s.tempo === 'lenta'),
    [filteredSongs]
  );

  const totalFast = songs.filter((s) => s.tempo === 'rapida').length;
  const totalSlow = songs.filter((s) => s.tempo === 'lenta').length;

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
      rehearsalNotes,
      lyricsChords,
    });
    closeModal();
  };

  const handleSearchExternal = async () => {
    const q = (apiQuery || `${title} ${artist}`).trim();
    if (!q) return;
    setApiLoading(true);
    setApiError('');
    setLyricsResults([]);
    setMetaResults([]);
    try {
      if (apiMode === 'lyrics') {
        const results = await searchFreeLyricsApi(q);
        setLyricsResults(results);
        if (results.length === 0) {
          setApiError('Sin resultados en LRCLIB. Prueba con CifraClub o LaCuerda.');
        }
      } else {
        const results = await searchFreeMetadataApi(q);
        setMetaResults(results);
        if (results.length === 0) setApiError('Sin resultados en iTunes.');
      }
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Error consultando la API.');
    } finally {
      setApiLoading(false);
    }
  };

  const handleCleanChords = () => {
    if (!lyricsChords.trim()) return;
    const { cleaned, detectedTitle, detectedArtist, detectedKey } =
      cleanPastedChordSheet(lyricsChords);
    setLyricsChords(cleaned);
    if (detectedTitle && !title.trim()) setTitle(detectedTitle);
    if (detectedArtist && !artist.trim()) setArtist(detectedArtist);
    if (detectedKey && (MUSICAL_KEYS as readonly string[]).includes(detectedKey)) {
      setOriginalKey(detectedKey);
    }
    showToast('Acordes limpiados y normalizados', 'info');
  };

  const handleImportChordProFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const { cleaned, detectedTitle, detectedArtist, detectedKey } = cleanPastedChordSheet(text);
      setLyricsChords(cleaned);
      if (detectedTitle) setTitle(detectedTitle);
      else if (!title.trim()) setTitle(file.name.replace(/\.(cho|chopro|crd|txt)$/i, ''));
      if (detectedArtist) setArtist(detectedArtist);
      if (detectedKey && (MUSICAL_KEYS as readonly string[]).includes(detectedKey)) {
        setOriginalKey(detectedKey);
      }
      showToast(`Archivo "${file.name}" cargado`);
    } catch {
      showToast('No se pudo leer el archivo.', 'err');
    } finally {
      e.target.value = '';
    }
  };

  const searchTermEncoded = encodeURIComponent(
    `${title} ${artist}`.trim() || apiQuery.trim() || 'alabanza'
  );

  const renderSongRow = (song: Song) => (
    <div
      key={song.id}
      className="list-row clickable"
      role="button"
      tabIndex={0}
      onClick={() => onOpenSong(song)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpenSong(song);
        }
      }}
    >
      <div className="list-row-main">
        <div className="list-row-title">{song.title}</div>
        <div className="list-row-sub">
          {song.artist}
          {song.bpm ? ` · ${song.bpm} BPM` : ''} ·{' '}
          {song.timesPlayed === 0 ? 'Sin tocar' : `${song.timesPlayed}×`}
          {!song.lyricsChords?.trim() ? ' · Sin letra' : ''}
        </div>
      </div>

      <div className="list-row-end">
        {song.youtubeUrl && (
          <a
            href={song.youtubeUrl}
            target="_blank"
            rel="noreferrer"
            className="icon-circle-btn"
            style={{ width: 34, height: 34 }}
            aria-label={`Escuchar ${song.title}`}
            onClick={(e) => e.stopPropagation()}
          >
            <ExternalLink size={14} />
          </a>
        )}
        {isAdmin && (
          <>
            <button
              type="button"
              className="icon-circle-btn"
              style={{ width: 34, height: 34 }}
              aria-label={`Editar ${song.title}`}
              onClick={(e) => {
                e.stopPropagation();
                openModal(song);
              }}
            >
              <Edit3 size={14} />
            </button>
            <button
              type="button"
              className="icon-circle-btn"
              style={{ width: 34, height: 34, color: 'var(--danger)' }}
              aria-label={`Eliminar ${song.title}`}
              onClick={(e) => {
                e.stopPropagation();
                if (window.confirm(`¿Eliminar "${song.title}" del repertorio?`)) {
                  void deleteSong(song.id);
                }
              }}
            >
              <Trash2 size={14} />
            </button>
          </>
        )}
        <span className="key-badge">{song.originalKey}</span>
      </div>
    </div>
  );

  return (
    <div className="stack">
      <div className="row-between">
        <h1>Canciones</h1>
        <button
          type="button"
          className="btn btn-sm btn-tinted"
          onClick={() => setSortBy((s) => (s === 'az' ? 'least' : 'az'))}
        >
          <ArrowUpDown size={14} />
          {sortBy === 'az' ? 'A–Z' : 'Menos tocadas'}
        </button>
      </div>

      {/* Search & Native Segmented Control */}
      <search className="stack-sm">
        <div style={{ position: 'relative' }}>
          <Search
            size={16}
            className="muted"
            style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)' }}
          />
          <input
            type="search"
            aria-label="Buscar canción, artista o tono"
            autoCorrect="off"
            spellCheck={false}
            placeholder="Buscar título, artista o tono..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ paddingLeft: 40 }}
          />
        </div>

        <div className="segmented" role="tablist" aria-label="Sección del repertorio">
          <button
            type="button"
            className={`segmented-btn ${tempoFilter === 'all' ? 'active' : ''}`}
            onClick={() => setTempoFilter('all')}
          >
            Todas ({songs.length})
          </button>
          <button
            type="button"
            className={`segmented-btn ${tempoFilter === 'rapida' ? 'active' : ''}`}
            onClick={() => setTempoFilter('rapida')}
          >
            Rápidas ({totalFast})
          </button>
          <button
            type="button"
            className={`segmented-btn ${tempoFilter === 'lenta' ? 'active' : ''}`}
            onClick={() => setTempoFilter('lenta')}
          >
            Lentas ({totalSlow})
          </button>
        </div>
      </search>

      {/* Two-Section Hairline Lists (Zero Nested Cards) */}
      {filteredSongs.length === 0 ? (
        <div className="surface-panel" style={{ textAlign: 'center', padding: 28 }}>
          <p className="muted" style={{ margin: 0 }}>
            {songs.length === 0
              ? 'El repertorio aún está vacío.'
              : 'Ninguna canción coincide con tu búsqueda.'}
          </p>
        </div>
      ) : (
        <div className="stack">
          {(tempoFilter === 'all' || tempoFilter === 'rapida') && (
            <section className="stack-sm">
              <div className="row-between">
                <h3>Rápidas · Alabanza ({fastSongs.length})</h3>
                {isAdmin && (
                  <button
                    type="button"
                    className="btn btn-sm btn-soft"
                    onClick={() => openModal(undefined, 'rapida')}
                  >
                    <Plus size={14} /> Rápida
                  </button>
                )}
              </div>
              {fastSongs.length === 0 ? (
                <p className="muted" style={{ margin: 0, fontSize: '0.86rem' }}>
                  Sin canciones rápidas en este filtro.
                </p>
              ) : (
                <div className="list-group">{fastSongs.map(renderSongRow)}</div>
              )}
            </section>
          )}

          {(tempoFilter === 'all' || tempoFilter === 'lenta') && (
            <section className="stack-sm">
              <div className="row-between">
                <h3>Lentas · Adoración ({slowSongs.length})</h3>
                {isAdmin && (
                  <button
                    type="button"
                    className="btn btn-sm btn-soft"
                    onClick={() => openModal(undefined, 'lenta')}
                  >
                    <Plus size={14} /> Lenta
                  </button>
                )}
              </div>
              {slowSongs.length === 0 ? (
                <p className="muted" style={{ margin: 0, fontSize: '0.86rem' }}>
                  Sin canciones lentas en este filtro.
                </p>
              ) : (
                <div className="list-group">{slowSongs.map(renderSongRow)}</div>
              )}
            </section>
          )}
        </div>
      )}

      {/* Contextual Leader FAB */}
      {isAdmin && (
        <button
          type="button"
          className="fab no-print"
          onClick={() => openModal()}
          aria-label="Cargar nueva canción"
        >
          <Plus size={18} strokeWidth={2.2} />
          <span>Canción</span>
        </button>
      )}

      {/* Bottom Sheet: Create / Edit Song */}
      <dialog ref={dialogRef} aria-labelledby="song-modal-title">
        <div className="sheet-handle" />
        <div className="stack">
          <div className="row-between">
            <h2 id="song-modal-title">{editId ? 'Editar canción' : 'Nueva canción'}</h2>
            <button
              type="button"
              className="btn btn-sm btn-icon btn-tinted"
              aria-label="Cerrar"
              onClick={closeModal}
            >
              <X size={16} />
            </button>
          </div>

          {/* Free APIs & Shortcuts Box */}
          <div className="surface-tinted stack-sm">
            <div className="segmented">
              <button
                type="button"
                className={`segmented-btn ${apiMode === 'lyrics' ? 'active' : ''}`}
                onClick={() => setApiMode('lyrics')}
              >
                Buscar letra (LRCLIB)
              </button>
              <button
                type="button"
                className={`segmented-btn ${apiMode === 'metadata' ? 'active' : ''}`}
                onClick={() => setApiMode('metadata')}
              >
                Datos y YouTube (iTunes)
              </button>
            </div>

            <div className="row-wrap" style={{ flexWrap: 'nowrap' }}>
              <input
                type="search"
                placeholder="Título o artista..."
                value={apiQuery}
                onChange={(e) => setApiQuery(e.target.value)}
                style={{ flex: 1, minHeight: 42, background: 'var(--surface)' }}
              />
              <button
                type="button"
                className="btn btn-sm btn-soft"
                disabled={apiLoading}
                onClick={handleSearchExternal}
              >
                {apiLoading ? '...' : 'Buscar'}
              </button>
            </div>

            <div className="row-wrap" style={{ gap: 6 }}>
              <a
                href={`https://www.cifraclub.com/?q=${searchTermEncoded}`}
                target="_blank"
                rel="noreferrer"
                className="btn btn-sm"
              >
                <ExternalLink size={13} /> CifraClub
              </a>
              <a
                href={`https://acordes.lacuerda.net/busca.php?canc=1&exp=${searchTermEncoded}`}
                target="_blank"
                rel="noreferrer"
                className="btn btn-sm"
              >
                <ExternalLink size={13} /> LaCuerda
              </a>
              <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                <FileUp size={13} /> Archivo .cho/.txt
                <input
                  type="file"
                  accept=".cho,.chopro,.crd,.txt"
                  onChange={handleImportChordProFile}
                  style={{ display: 'none' }}
                />
              </label>
            </div>

            {apiError && (
              <p className="muted" style={{ margin: 0, fontSize: '0.8rem' }}>
                {apiError}
              </p>
            )}

            {lyricsResults.length > 0 && (
              <div className="list-group" style={{ maxHeight: 160, overflowY: 'auto' }}>
                {lyricsResults.map((res) => (
                  <button
                    key={res.id}
                    type="button"
                    className="list-row"
                    onClick={() => {
                      setTitle(res.trackName);
                      setArtist(res.artistName);
                      setLyricsChords(res.plainLyrics || '');
                      setYoutubeUrl(
                        `https://www.youtube.com/results?search_query=${encodeURIComponent(
                          `${res.trackName} ${res.artistName}`
                        )}`
                      );
                      setLyricsResults([]);
                    }}
                  >
                    <div className="list-row-main">
                      <div className="list-row-title">{res.trackName}</div>
                      <div className="list-row-sub">{res.artistName}</div>
                    </div>
                    <span className="pill pill-accent">Usar</span>
                  </button>
                ))}
              </div>
            )}

            {metaResults.length > 0 && (
              <div className="list-group" style={{ maxHeight: 160, overflowY: 'auto' }}>
                {metaResults.map((res) => (
                  <button
                    key={res.trackId}
                    type="button"
                    className="list-row"
                    onClick={() => {
                      setTitle(res.trackName);
                      setArtist(res.artistName);
                      setYoutubeUrl(res.youtubeSearchUrl);
                      setMetaResults([]);
                    }}
                  >
                    <div className="list-row-main">
                      <div className="list-row-title">{res.trackName}</div>
                      <div className="list-row-sub">{res.artistName}</div>
                    </div>
                    <span className="pill pill-accent">Completar</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <form onSubmit={handleSave} className="stack-sm">
            <div className="grid-2">
              <div className="field">
                <label htmlFor="s-title">Título</label>
                <input
                  id="s-title"
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ej. Cuán Grande Es Dios"
                />
              </div>
              <div className="field">
                <label htmlFor="s-artist">Artista</label>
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
                <label htmlFor="s-key">Tono</label>
                <select id="s-key" value={originalKey} onChange={(e) => setOriginalKey(e.target.value)}>
                  {MUSICAL_KEYS.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="s-tempo">Sección</label>
                <select
                  id="s-tempo"
                  value={tempo}
                  onChange={(e) => setTempo(e.target.value as SongTempo)}
                >
                  <option value="rapida">Rápida (Alabanza)</option>
                  <option value="lenta">Lenta (Adoración)</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="s-bpm">BPM</label>
                <input
                  id="s-bpm"
                  type="number"
                  min={40}
                  max={220}
                  placeholder="74"
                  value={bpm}
                  onChange={(e) => setBpm(e.target.value)}
                />
              </div>
            </div>

            <div className="grid-2">
              <div className="field">
                <label htmlFor="s-yt">YouTube (opcional)</label>
                <input
                  id="s-yt"
                  type="url"
                  placeholder="https://youtube.com/..."
                  value={youtubeUrl}
                  onChange={(e) => setYoutubeUrl(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="s-rehearsal">Nota de ensayo (opcional)</label>
                <input
                  id="s-rehearsal"
                  type="text"
                  placeholder="Ej. Entra piano solo · Puente x2"
                  value={rehearsalNotes}
                  onChange={(e) => setRehearsalNotes(e.target.value)}
                />
              </div>
            </div>

            <div className="field">
              <div className="row-between">
                <label htmlFor="s-lyrics">Letra y acordes</label>
                <button
                  type="button"
                  className="btn btn-sm btn-soft"
                  disabled={!lyricsChords.trim()}
                  onClick={handleCleanChords}
                >
                  <Wand2 size={13} /> Limpiar CifraClub
                </button>
              </div>
              <textarea
                id="s-lyrics"
                className="mono-input"
                rows={8}
                placeholder={`[Coro]\nA              E/G#\nAl que está sentado en el trono`}
                value={lyricsChords}
                onChange={(e) => setLyricsChords(e.target.value)}
              />
            </div>

            {lyricsChords.trim() && (
              <div className="surface-tinted row-between" style={{ padding: '10px 12px', fontSize: '0.82rem' }}>
                <span className="row-wrap" style={{ gap: 6 }}>
                  <Sparkles size={14} color="var(--accent)" />
                  <span>{liveAnalysis.chordCount} acordes</span>
                  {liveAnalysis.estimatedKey && (
                    <span className="pill pill-accent">Detectado {liveAnalysis.estimatedKey}</span>
                  )}
                </span>
                {liveAnalysis.estimatedKey && liveAnalysis.estimatedKey !== originalKey && (
                  <button
                    type="button"
                    className="btn btn-sm btn-tinted"
                    onClick={() => setOriginalKey(liveAnalysis.estimatedKey!)}
                  >
                    Usar {liveAnalysis.estimatedKey}
                  </button>
                )}
              </div>
            )}

            <button type="submit" className="btn btn-primary btn-block">
              Guardar canción
            </button>
          </form>
        </div>
      </dialog>
    </div>
  );
}
