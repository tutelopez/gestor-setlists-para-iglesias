import React, { useMemo, useRef, useState } from 'react';
import {
  Edit3,
  ExternalLink,
  FileUp,
  Flame,
  Heart,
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

export function SongsView({ onOpenSong, editingSongExternal, onClearEditingExternal }: SongsViewProps) {
  const { currentUser, songs, saveSong, deleteSong, showToast } = useApp();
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
      setTempo(defaultTempo || 'lenta');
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

  const fastSongs = useMemo(() => filteredSongs.filter((s) => s.tempo === 'rapida'), [filteredSongs]);
  const slowSongs = useMemo(() => filteredSongs.filter((s) => s.tempo === 'lenta'), [filteredSongs]);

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
          setApiError('No se encontraron letras en LRCLIB. Prueba con otro título o usa los accesos a CifraClub / LaCuerda.');
        }
      } else {
        const results = await searchFreeMetadataApi(q);
        setMetaResults(results);
        if (results.length === 0) {
          setApiError('No se encontraron resultados en iTunes Search.');
        }
      }
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Error consultando la API.');
    } finally {
      setApiLoading(false);
    }
  };

  const handleCleanChords = () => {
    if (!lyricsChords.trim()) return;
    const { cleaned, detectedTitle, detectedArtist, detectedKey } = cleanPastedChordSheet(lyricsChords);
    setLyricsChords(cleaned);
    if (detectedTitle && !title.trim()) setTitle(detectedTitle);
    if (detectedArtist && !artist.trim()) setArtist(detectedArtist);
    if (detectedKey && (MUSICAL_KEYS as readonly string[]).includes(detectedKey)) {
      setOriginalKey(detectedKey);
    }
    showToast('Formato de acordes limpiado y normalizado', 'info');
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
      showToast(`Archivo "${file.name}" importado`, 'ok');
    } catch {
      showToast('No se pudo leer el archivo.', 'err');
    } finally {
      e.target.value = '';
    }
  };

  const searchTermEncoded = encodeURIComponent(`${title} ${artist}`.trim() || apiQuery.trim() || 'alabanza');

  const renderSongRow = (song: Song) => (
    <div key={song.id} className="song-row" onClick={() => onOpenSong(song)}>
      <div className="song-row-main">
        <div className="song-row-title">{song.title}</div>
        <div className="song-row-meta">
          {song.artist}
          {song.bpm ? ` · ${song.bpm} BPM` : ''}
          {!song.lyricsChords?.trim() && ' · sin letra aún'}
        </div>
      </div>
      <div className="song-row-right">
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
        {isAdmin && (
          <>
            <button
              type="button"
              className="btn btn-sm btn-icon"
              title="Editar canción"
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
              className="btn btn-sm btn-danger btn-icon"
              title="Eliminar canción"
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
      </div>
    </div>
  );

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
            <label htmlFor="tempo-filter">Vista por sección</label>
            <select
              id="tempo-filter"
              value={tempoFilter}
              onChange={(e) => setTempoFilter(e.target.value as 'all' | SongTempo)}
            >
              <option value="all">Ambas secciones ({songs.length})</option>
              <option value="rapida">Solo Rápidas ({songs.filter((s) => s.tempo === 'rapida').length})</option>
              <option value="lenta">Solo Lentas ({songs.filter((s) => s.tempo === 'lenta').length})</option>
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

      {/* Two-Section Split Repertoire: Canciones Rápidas & Canciones Lentas */}
      {filteredSongs.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: 28 }}>
          <p className="muted" style={{ margin: 0 }}>
            No hay canciones que coincidan con tu búsqueda.
          </p>
        </div>
      ) : (
        <div className="stack" style={{ gap: 22 }}>
          {(tempoFilter === 'all' || tempoFilter === 'rapida') && (
            <section className="card card-accent stack" style={{ gap: 10 }}>
              <div className="row-between">
                <div className="row-wrap">
                  <Flame size={20} color="var(--accent)" />
                  <h3>Canciones Rápidas / Alabanza ({fastSongs.length})</h3>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    className="btn btn-sm btn-soft"
                    onClick={() => openModal(undefined, 'rapida')}
                  >
                    <Plus size={14} /> Agregar rápida
                  </button>
                )}
              </div>
              {fastSongs.length === 0 ? (
                <p className="muted" style={{ margin: 0, fontSize: '0.9rem' }}>
                  No hay canciones rápidas en esta búsqueda.
                </p>
              ) : (
                <div className="stack" style={{ gap: 8 }}>
                  {fastSongs.map(renderSongRow)}
                </div>
              )}
            </section>
          )}

          {(tempoFilter === 'all' || tempoFilter === 'lenta') && (
            <section className="card card-accent stack" style={{ gap: 10 }}>
              <div className="row-between">
                <div className="row-wrap">
                  <Heart size={20} color="var(--accent)" />
                  <h3>Canciones Lentas / Adoración ({slowSongs.length})</h3>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    className="btn btn-sm btn-soft"
                    onClick={() => openModal(undefined, 'lenta')}
                  >
                    <Plus size={14} /> Agregar lenta
                  </button>
                )}
              </div>
              {slowSongs.length === 0 ? (
                <p className="muted" style={{ margin: 0, fontSize: '0.9rem' }}>
                  No hay canciones lentas en esta búsqueda.
                </p>
              ) : (
                <div className="stack" style={{ gap: 8 }}>
                  {slowSongs.map(renderSongRow)}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* Native <dialog> for Create / Edit Song with Free APIs, Smart Shortcuts & Chord Cleaner */}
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

          {/* Free API Search (LRCLIB + iTunes) + Smart CifraClub/LaCuerda Shortcuts */}
          <div className="card stack" style={{ background: 'var(--surface-2)', padding: 12, gap: 10 }}>
            <div className="row-between">
              <div style={{ fontSize: '0.84rem', fontWeight: 700 }}>
                <Search size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                Buscador gratis (LRCLIB Letras + iTunes Metadatos)
              </div>
              <div className="row-wrap" style={{ gap: 6 }}>
                <button
                  type="button"
                  className={`btn btn-sm ${apiMode === 'lyrics' ? 'btn-primary' : ''}`}
                  onClick={() => setApiMode('lyrics')}
                >
                  Letras (LRCLIB)
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${apiMode === 'metadata' ? 'btn-primary' : ''}`}
                  onClick={() => setApiMode('metadata')}
                >
                  Artista / YouTube (iTunes)
                </button>
              </div>
            </div>

            <div className="row-wrap">
              <input
                type="search"
                placeholder="Buscar canción o artista..."
                value={apiQuery}
                onChange={(e) => setApiQuery(e.target.value)}
                style={{ flex: 1, minHeight: 40 }}
              />
              <button
                type="button"
                className="btn btn-sm btn-soft"
                disabled={apiLoading}
                onClick={handleSearchExternal}
              >
                {apiLoading ? 'Buscando...' : 'Buscar'}
              </button>
            </div>

            {/* Smart shortcuts to open chords on CifraClub / LaCuerda / YouTube */}
            <div className="row-wrap" style={{ gap: 6 }}>
              <span className="muted" style={{ fontSize: '0.78rem' }}>Buscar acordes rápido en:</span>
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
                <ExternalLink size={13} /> LaCuerda.net
              </a>
              <a
                href={`https://www.youtube.com/results?search_query=${searchTermEncoded}`}
                target="_blank"
                rel="noreferrer"
                className="btn btn-sm"
              >
                <ExternalLink size={13} /> YouTube
              </a>
              <label className="btn btn-sm btn-soft" style={{ cursor: 'pointer' }}>
                <FileUp size={13} /> Archivo .cho / .txt
                <input
                  type="file"
                  accept=".cho,.chopro,.crd,.txt"
                  onChange={handleImportChordProFile}
                  style={{ display: 'none' }}
                />
              </label>
            </div>

            {apiError && <p className="muted" style={{ margin: 0, fontSize: '0.82rem' }}>{apiError}</p>}

            {lyricsResults.length > 0 && (
              <div className="stack" style={{ gap: 6, maxHeight: 160, overflowY: 'auto' }}>
                {lyricsResults.map((res) => (
                  <button
                    key={res.id}
                    type="button"
                    className="btn btn-sm"
                    style={{ justifyContent: 'space-between', textAlign: 'left' }}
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
                    <span>
                      <strong>{res.trackName}</strong> · {res.artistName}
                    </span>
                    <span className="pill pill-accent">Importar letra</span>
                  </button>
                ))}
              </div>
            )}

            {metaResults.length > 0 && (
              <div className="stack" style={{ gap: 6, maxHeight: 160, overflowY: 'auto' }}>
                {metaResults.map((res) => (
                  <button
                    key={res.trackId}
                    type="button"
                    className="btn btn-sm"
                    style={{ justifyContent: 'space-between', textAlign: 'left' }}
                    onClick={() => {
                      setTitle(res.trackName);
                      setArtist(res.artistName);
                      setYoutubeUrl(res.youtubeSearchUrl);
                      setMetaResults([]);
                    }}
                  >
                    <span>
                      <strong>{res.trackName}</strong> · {res.artistName}
                    </span>
                    <span className="pill pill-accent">Autocompletar</span>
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
                <label htmlFor="s-tempo">Sección / Ritmo</label>
                <select id="s-tempo" value={tempo} onChange={(e) => setTempo(e.target.value as SongTempo)}>
                  <option value="rapida">Rápida (Alabanza)</option>
                  <option value="lenta">Lenta (Adoración)</option>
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
              <label htmlFor="s-rehearsal">Notas del ensayo / indicaciones para la banda (opcional)</label>
              <input
                id="s-rehearsal"
                type="text"
                placeholder="Ej. Entra solo piano y voz · Batería entra en el coro 2 · Repetir puente x2"
                value={rehearsalNotes}
                onChange={(e) => setRehearsalNotes(e.target.value)}
              />
            </div>

            <div className="field">
              <div className="row-between">
                <label htmlFor="s-lyrics">Letra y acordes (CifraClub, LaCuerda o ChordPro)</label>
                <button
                  type="button"
                  className="btn btn-sm btn-soft"
                  disabled={!lyricsChords.trim()}
                  onClick={handleCleanChords}
                >
                  <Wand2 size={14} /> Limpiar formato CifraClub / LaCuerda
                </button>
              </div>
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
