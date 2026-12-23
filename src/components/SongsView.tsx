import React, { useMemo, useRef, useState } from 'react';
import {
  ExternalLink,
  FileUp,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import { InsertNoteButton } from './SongNotes';
import { useApp } from '../context/AppContext';
import {
  analyzeSong,
  cleanPastedChordSheet,
  searchFreeLyricsApi,
  searchFreeMetadataApi,
  type ExternalLyricsResult,
  type ExternalMetadataResult,
} from '../lib/chords';
import {
  findVocalist,
  MAX_TAGS,
  MAX_VOCALISTS,
  normalizeText,
  splitPeople,
  uniqueNames,
  VOICE_ROLES,
} from '../lib/vocals';
import { ProposalsView } from './ProposalsView';
import { Sheet } from './Sheet';
import { LeadPill, SongRow, type OpenSong } from './SongRow';
import { MUSICAL_KEYS, type Song, type SongTempo, type SongVocalist } from '../types';

export type SongsSection = 'repertoire' | 'new';

interface SongsViewProps {
  section: SongsSection;
  onChangeSection: (section: SongsSection) => void;
  onOpenSong: OpenSong;
  editingSongExternal?: Song | null;
  onClearEditingExternal?: () => void;
}

export function SongsView({
  section,
  onChangeSection,
  onOpenSong,
  editingSongExternal,
  onClearEditingExternal,
}: SongsViewProps) {
  const {
    currentUser,
    users,
    songs,
    services,
    activeGroupId,
    songProposals,
    songEdits,
    saveSong,
    showToast,
  } = useApp();
  const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'superadmin';

  const [query, setQuery] = useState('');
  const [tempoFilter, setTempoFilter] = useState<'all' | SongTempo>('all');
  const [voiceFilter, setVoiceFilter] = useState('');
  const [tagFilter, setTagFilter] = useState('');
  const [sortBy, setSortBy] = useState<'az' | 'least'>('az');
  const [filtering, setFiltering] = useState(false);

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
  const [vocalists, setVocalists] = useState<SongVocalist[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');

  // Free APIs search (LRCLIB + iTunes)
  const [apiQuery, setApiQuery] = useState('');
  const [apiMode, setApiMode] = useState<'lyrics' | 'metadata'>('lyrics');
  const [lyricsResults, setLyricsResults] = useState<ExternalLyricsResult[]>([]);
  const [metaResults, setMetaResults] = useState<ExternalMetadataResult[]>([]);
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
      setRehearsalNotes(song.rehearsalNotes || '');
      setLyricsChords(song.lyricsChords);
      setVocalists(song.vocalists || []);
      setTags(song.tags || []);
    } else {
      setEditId(undefined);
      setTitle('');
      setArtist('');
      setOriginalKey('G');
      setTempo(tempoFilter === 'rapida' ? 'rapida' : 'lenta');
      setBpm('');
      setYoutubeUrl('');
      setRehearsalNotes('');
      setLyricsChords('');
      setVocalists([]);
      setTags([]);
    }
    setTagInput('');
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

  const byName = (a: string, b: string) => a.localeCompare(b, 'es');
  const voiceOptions = useMemo(
    () => uniqueNames(songs.flatMap((s) => (s.vocalists || []).map((v) => v.name))).sort(byName),
    [songs]
  );
  const tagOptions = useMemo(
    () => uniqueNames(songs.flatMap((s) => s.tags || [])).sort(byName),
    [songs]
  );
  // Suggested when typing a singer: known singers, members registered as voices, past crews
  const singerSuggestions = useMemo(
    () =>
      uniqueNames([
        ...voiceOptions,
        ...users
          .filter(
            (u) =>
              u.status === 'approved' &&
              normalizeText(u.instrument || '').includes('voz') &&
              (u.groupIds.length === 0 || u.groupIds.includes(activeGroupId))
          )
          .map((u) => u.displayName),
        ...services
          .filter((s) => s.groupId === activeGroupId)
          .flatMap((s) => VOICE_ROLES.flatMap((role) => splitPeople(s.crew?.[role] || ''))),
      ]).sort(byName),
    [voiceOptions, users, services, activeGroupId]
  );
  // Ignored if the last song with that singer or tag is gone
  const activeVoice = voiceOptions.includes(voiceFilter) ? voiceFilter : '';
  const activeTag = tagOptions.includes(tagFilter) ? tagFilter : '';

  const commitTags = (text: string) =>
    uniqueNames([...tags, ...text.split(',')]).slice(0, MAX_TAGS);

  const addTags = (text: string) => {
    setTags(commitTags(text));
    setTagInput('');
  };

  const filteredSongs = useMemo(() => {
    const q = normalizeText(query);
    return songs
      .filter((s) => {
        if (tempoFilter !== 'all' && s.tempo !== tempoFilter) return false;
        if (activeVoice && !findVocalist(s, activeVoice)) return false;
        if (activeTag && !s.tags?.some((t) => normalizeText(t) === normalizeText(activeTag))) {
          return false;
        }
        if (!q) return true;
        return (
          [s.title, s.artist, s.originalKey, ...(s.tags || [])].some((text) =>
            normalizeText(text).includes(q)
          ) || Boolean(s.vocalists?.some((v) => normalizeText(v.name).includes(q)))
        );
      })
      .sort((a, b) => {
        if (sortBy === 'least') {
          return a.timesPlayed - b.timesPlayed || a.title.localeCompare(b.title);
        }
        return a.title.localeCompare(b.title);
      });
  }, [songs, query, tempoFilter, sortBy, activeVoice, activeTag]);

  const activeFilters = [tempoFilter !== 'all', activeTag, sortBy !== 'az'].filter(Boolean).length;
  const clearFilters = () => {
    setTempoFilter('all');
    setTagFilter('');
    setSortBy('az');
  };
  const pendingNew = isAdmin
    ? [...songProposals, ...songEdits].filter(
        (p) =>
          (p.status === 'proposed' || p.status === 'pending') &&
          (!activeGroupId || p.groupId === activeGroupId)
      ).length
    : 0;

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
      vocalists,
      tags: commitTags(tagInput),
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

  return (
    <div className="stack">
      <h1>Canciones</h1>

      <div className="segmented" role="group" aria-label="Sección">
        <button
          type="button"
          className={`segmented-btn ${section === 'repertoire' ? 'active' : ''}`}
          aria-pressed={section === 'repertoire'}
          onClick={() => onChangeSection('repertoire')}
        >
          Repertorio
        </button>
        <button
          type="button"
          className={`segmented-btn ${section === 'new' ? 'active' : ''}`}
          aria-pressed={section === 'new'}
          onClick={() => onChangeSection('new')}
        >
          Nuevas{pendingNew > 0 ? ` (${pendingNew})` : ''}
        </button>
      </div>

      {section === 'new' ? (
        <ProposalsView onOpenSong={onOpenSong} />
      ) : (
        <>
          <search className="row-wrap" style={{ flexWrap: 'nowrap' }}>
            <div style={{ position: 'relative', flex: 1 }}>
              <Search
                size={20}
                className="muted"
                style={{
                  position: 'absolute',
                  left: 14,
                  top: '50%',
                  transform: 'translateY(-50%)',
                }}
              />
              <input
                type="search"
                className="on-bg"
                aria-label="Buscar canción, artista, voz o tono"
                autoCorrect="off"
                spellCheck={false}
                placeholder="Buscar canción"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                style={{ paddingLeft: 44 }}
              />
            </div>
            <button
              type="button"
              className={`btn ${activeFilters > 0 ? 'btn-ink' : 'btn-tinted on-bg'}`}
              aria-label={activeFilters > 0 ? `Filtros, ${activeFilters} en uso` : 'Filtros'}
              onClick={() => setFiltering(true)}
            >
              <SlidersHorizontal size={20} />
              {activeFilters > 0 && activeFilters}
            </button>
          </search>

          {voiceOptions.length > 0 && (
            <div className="chip-row" role="group" aria-label="Filtrar por voz principal">
              {['', ...voiceOptions].map((name) => (
                <button
                  key={name}
                  type="button"
                  className={`chip ${activeVoice === name ? 'active' : ''}`}
                  aria-pressed={activeVoice === name}
                  onClick={() => setVoiceFilter(name)}
                >
                  {name || 'Todas las voces'}
                </button>
              ))}
            </div>
          )}

          {filteredSongs.length === 0 ? (
            <div className="surface-panel" style={{ textAlign: 'center', padding: 28 }}>
              <p className="muted" style={{ margin: 0 }}>
                {songs.length === 0
                  ? 'El repertorio aún está vacío.'
                  : 'Ninguna canción coincide con tu búsqueda.'}
              </p>
            </div>
          ) : (
            <div className="list-group wide">
              {filteredSongs.map((song) => {
                const singer = findVocalist(song, activeVoice);
                return (
                  <SongRow
                    key={song.id}
                    title={song.title}
                    songKey={singer?.key || song.originalKey}
                    detail={
                      <>
                        {song.artist}
                        {sortBy === 'least' &&
                          (song.timesPlayed === 0
                            ? ', sin tocar'
                            : `, ${song.timesPlayed === 1 ? '1 vez' : `${song.timesPlayed} veces`}`)}
                        {!song.lyricsChords?.trim() && ', falta la letra'}
                      </>
                    }
                    labels={song.vocalists?.map((v) => (
                      <LeadPill key={v.name} name={`${v.name} en ${v.key}`} />
                    ))}
                    tags={song.tags}
                    onOpen={() => onOpenSong(song, singer?.key)}
                  />
                );
              })}
            </div>
          )}

          {isAdmin && (
            <button type="button" className="fab no-print" onClick={() => openModal()}>
              <Plus size={22} /> Canción
            </button>
          )}
        </>
      )}

      {filtering && (
        <Sheet title="Filtros" onClose={() => setFiltering(false)}>
          <div className="stack">
            <FilterChoice
              label="Tempo"
              value={tempoFilter}
              onChange={setTempoFilter}
              options={[
                ['all', 'Todas'],
                ['rapida', 'Rápidas'],
                ['lenta', 'Lentas'],
              ]}
            />
            {tagOptions.length > 0 && (
              <FilterChoice
                label="Temática"
                value={activeTag}
                onChange={setTagFilter}
                options={[['', 'Todas'], ...tagOptions.map((t): [string, string] => [t, t])]}
              />
            )}
            <FilterChoice
              label="Orden"
              value={sortBy}
              onChange={setSortBy}
              options={[
                ['az', 'De la A a la Z'],
                ['least', 'Menos tocadas primero'],
              ]}
            />
            <div className="answers">
              <button type="button" className="btn btn-tinted" onClick={clearFilters}>
                Quitar filtros
              </button>
              <button type="button" className="btn btn-ink" onClick={() => setFiltering(false)}>
                Ver {filteredSongs.length === 1 ? '1 canción' : `${filteredSongs.length} canciones`}
              </button>
            </div>
          </div>
        </Sheet>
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
              <p className="muted" style={{ margin: 0, fontSize: '0.9rem' }}>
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
                <select
                  id="s-key"
                  value={originalKey}
                  onChange={(e) => setOriginalKey(e.target.value)}
                >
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
                <label htmlFor="s-yt">Audio de referencia (opcional)</label>
                <input
                  id="s-yt"
                  type="url"
                  placeholder="Link de YouTube, Spotify u otro"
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

            <div className="field" role="group" aria-labelledby="s-voices-label">
              <div className="row-between">
                <strong id="s-voices-label" style={{ fontSize: '0.9rem' }}>
                  Voz principal y tono de cada cantante
                </strong>
                <button
                  type="button"
                  className="btn btn-sm btn-soft"
                  disabled={vocalists.length >= MAX_VOCALISTS}
                  onClick={() => setVocalists([...vocalists, { name: '', key: originalKey }])}
                >
                  <Plus size={13} /> Cantante
                </button>
              </div>
              {vocalists.length === 0 ? (
                <p className="muted" style={{ margin: 0, fontSize: '0.9rem' }}>
                  Agrega quién la canta y en qué tono. Ej. Fede en D, Juli en C.
                </p>
              ) : (
                <>
                  {vocalists.map((v, idx) => (
                    <div key={idx} className="row-wrap" style={{ flexWrap: 'nowrap' }}>
                      <input
                        type="text"
                        list="singer-suggestions"
                        aria-label={`Cantante ${idx + 1}`}
                        placeholder="Nombre"
                        maxLength={100}
                        value={v.name}
                        onChange={(e) =>
                          setVocalists(
                            vocalists.map((x, i) =>
                              i === idx ? { ...x, name: e.target.value } : x
                            )
                          )
                        }
                        style={{ flex: 1, minWidth: 0 }}
                      />
                      <select
                        aria-label={`Tono de ${v.name || `cantante ${idx + 1}`}`}
                        value={v.key}
                        onChange={(e) =>
                          setVocalists(
                            vocalists.map((x, i) => (i === idx ? { ...x, key: e.target.value } : x))
                          )
                        }
                        style={{ width: 84 }}
                      >
                        {MUSICAL_KEYS.map((k) => (
                          <option key={k} value={k}>
                            {k}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="btn btn-sm btn-icon btn-danger"
                        aria-label={`Quitar ${v.name || `cantante ${idx + 1}`}`}
                        onClick={() => setVocalists(vocalists.filter((_, i) => i !== idx))}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ))}
                  <p className="muted" style={{ margin: 0, fontSize: '0.9rem' }}>
                    La primera es la voz habitual. En cada servicio puedes elegir otra.
                  </p>
                </>
              )}
              <datalist id="singer-suggestions">
                {singerSuggestions.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </div>

            <div className="field">
              <label htmlFor="s-tags">Etiquetas por temática</label>
              {tags.length > 0 && (
                <div className="row-wrap" style={{ gap: 6 }}>
                  {tags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      className="btn btn-sm btn-soft"
                      aria-label={`Quitar etiqueta ${tag}`}
                      onClick={() => setTags(tags.filter((t) => t !== tag))}
                    >
                      {tag} <X size={12} />
                    </button>
                  ))}
                </div>
              )}
              <div className="row-wrap" style={{ flexWrap: 'nowrap' }}>
                <input
                  id="s-tags"
                  type="text"
                  list="tag-suggestions"
                  maxLength={60}
                  placeholder="Ej. Agradecimiento, Obrar de Dios"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addTags(tagInput);
                    }
                  }}
                  style={{ flex: 1, minWidth: 0 }}
                />
                <button
                  type="button"
                  className="btn btn-soft"
                  disabled={!tagInput.trim()}
                  onClick={() => addTags(tagInput)}
                >
                  <Plus size={14} /> Agregar
                </button>
              </div>
              <datalist id="tag-suggestions">
                {tagOptions.map((tag) => (
                  <option key={tag} value={tag} />
                ))}
              </datalist>
            </div>

            <div className="field">
              <div className="row-between">
                <label htmlFor="s-lyrics">Letra y acordes</label>
                <div className="row-wrap" style={{ gap: 6 }}>
                  <InsertNoteButton textareaId="s-lyrics" onChange={setLyricsChords} />
                  <button
                    type="button"
                    className="btn btn-sm btn-soft"
                    disabled={!lyricsChords.trim()}
                    onClick={handleCleanChords}
                  >
                    <Wand2 size={13} /> Limpiar CifraClub
                  </button>
                </div>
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
              <div
                className="surface-tinted row-between"
                style={{ padding: '10px 12px', fontSize: '0.9rem' }}
              >
                <span className="row-wrap" style={{ gap: 6 }}>
                  <Sparkles size={14} color="var(--accent-text)" />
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

function FilterChoice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (value: T) => void;
}) {
  return (
    <div className="stack-sm" role="group" aria-label={label}>
      <strong>{label}</strong>
      <div className="row-wrap">
        {options.map(([option, text]) => (
          <button
            key={option}
            type="button"
            className={`chip tinted ${value === option ? 'active' : ''}`}
            aria-pressed={value === option}
            onClick={() => onChange(option)}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}
