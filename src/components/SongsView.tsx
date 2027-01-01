import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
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
import { BusyButton, useBusy } from './Busy';
import {
  analyzeSong,
  cleanPastedChordSheet,
} from '../lib/chords';
import {
  findLyric,
  NO_FILTERS,
  pendingReasons,
  withoutMark,
  type SongListFilters,
} from '../lib/repertoire';
import { findVocalist, joinTags, normalizeText } from '../lib/vocals';
import { ProposalsView } from './ProposalsView';
import { Sheet } from './Sheet';
import { SongSearch } from './SongSearch';
import { AddSheetPages, SheetPages, useSongSheet } from './SongSheet';
import type { NewSheetPage } from '../lib/sheetPages';
import { SongLabelFields, useLabelOptions } from './SongLabels';
import { LeadPill, SongRow, type OpenSong } from './SongRow';
import { MUSICAL_KEYS, type Song, type SongTempo, type SongVocalist } from '../types';

export type SongsSection = 'repertoire' | 'new';

interface SongsViewProps {
  section: SongsSection;
  onChangeSection: (section: SongsSection) => void;
  /** Kept outside, so that the list is the same after opening or editing a song. */
  filters: SongListFilters;
  onFilter: (change: Partial<SongListFilters>) => void;
  onOpenSong: OpenSong;
  editingSongExternal?: Song | null;
  onClearEditingExternal?: () => void;
}

export function SongsView({
  section,
  onChangeSection,
  filters,
  onFilter,
  onOpenSong,
  editingSongExternal,
  onClearEditingExternal,
}: SongsViewProps) {
  const {
    currentUser,
    songs,
    activeGroupId,
    songProposals,
    songEdits,
    saveSong,
    addSheetPages,
    showToast,
  } = useApp();
  const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'superadmin';

  const { query, tempo: tempoFilter, voice: voiceFilter, tag: tagFilter, sortBy } = filters;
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
  // A new song has no place to save its pages until it is saved
  const [newPages, setNewPages] = useState<NewSheetPage[]>([]);
  const saved = useSongSheet(editId);
  const original = editId
    ? saved
    : {
        pages: newPages.map((page) => page.id),
        add: (added: NewSheetPage[]) => setNewPages((prev) => [...prev, ...added]),
        turn: (id: string, turned: NewSheetPage) =>
          setNewPages((prev) => prev.map((page) => (page.id === id ? turned : page))),
        remove: (id: string) => setNewPages((prev) => prev.filter((page) => page.id !== id)),
      };

  // Each opening starts the search again
  const [formOpen, setFormOpen] = useState(0);
  const [sheetShown, setSheetShown] = useState(false);
  const [saving, runSave] = useBusy();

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
    setNewPages([]);
    setFormOpen((n) => n + 1);
    setSheetShown(true);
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

  const { voiceOptions, tagOptions } = useLabelOptions();
  // Ignored if the last song with that singer or tag is gone
  const activeVoice = voiceOptions.includes(voiceFilter) ? voiceFilter : '';
  const activeTag = tagOptions.includes(tagFilter) ? tagFilter : '';

  const pendingSongs = useMemo(
    () => (isAdmin ? songs.filter((s) => pendingReasons(s).length > 0) : []),
    [songs, isAdmin]
  );
  // Once the last one is solved, the whole list comes back
  const pending = pendingSongs.length > 0 ? filters.pending : '';

  const filteredSongs = useMemo(() => {
    const q = normalizeText(query);
    const found: { song: Song; lyric?: string }[] = [];
    for (const song of pending ? pendingSongs : songs) {
      if (pending && pending !== 'any' && !pendingReasons(song).includes(pending)) continue;
      if (tempoFilter !== 'all' && song.tempo !== tempoFilter) continue;
      if (activeVoice && !findVocalist(song, activeVoice)) continue;
      if (
        activeTag &&
        !song.tags?.some((t) => normalizeText(t) === normalizeText(activeTag))
      ) {
        continue;
      }
      const labels = [
        song.title,
        song.artist,
        song.originalKey,
        ...(song.tags || []),
        ...(song.vocalists || []).map((v) => v.name),
      ];
      if (labels.some((text) => normalizeText(text).includes(q))) {
        found.push({ song });
      } else {
        const lyric = findLyric(song, query);
        if (lyric) found.push({ song, lyric });
      }
    }
    return found.sort(
      (a, b) =>
        // Whoever types a title expects it first, before the songs that only sing it
        Number(Boolean(a.lyric)) - Number(Boolean(b.lyric)) ||
        (sortBy === 'least' ? a.song.timesPlayed - b.song.timesPlayed : 0) ||
        a.song.title.localeCompare(b.song.title)
    );
  }, [songs, pendingSongs, pending, query, tempoFilter, sortBy, activeVoice, activeTag]);

  const activeFilters = [
    pending,
    activeVoice,
    activeTag,
    tempoFilter !== 'all',
    sortBy !== 'az',
  ].filter(Boolean).length;
  const clearFilters = () => onFilter({ ...NO_FILTERS, query });
  const howToLabel = isAdmin
    ? 'Abre una canción y toca "Voz y temáticas".'
    : 'Las carga el líder en cada canción.';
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
    await runSave(async () => {
      const song = await saveSong({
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
        tags: joinTags(tags, tagInput),
      });
      try {
        await addSheetPages(song.id, newPages);
      } catch {
        showToast('La canción se guardó, pero la hoja no. Agrégala de nuevo.', 'err');
      }
    });
    closeModal();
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
          Propuestas{pendingNew > 0 ? ` (${pendingNew})` : ''}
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
                aria-label="Buscar por título, artista, letra, voz o tono"
                autoCorrect="off"
                spellCheck={false}
                placeholder="Título, artista o letra"
                value={query}
                onChange={(e) => onFilter({ query: e.target.value })}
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

          {(pendingSongs.length > 0 || voiceOptions.length > 0) && (
            <div className="chip-row" role="group" aria-label="Filtros rápidos">
              {pendingSongs.length > 0 && (
                <button
                  type="button"
                  className={`chip ${pending ? 'active' : ''}`}
                  aria-pressed={Boolean(pending)}
                  onClick={() => onFilter({ pending: pending ? '' : 'any' })}
                >
                  Pendientes ({pendingSongs.length})
                </button>
              )}
              {(voiceOptions.length > 0 ? ['', ...voiceOptions] : []).map((name) => (
                <button
                  key={name}
                  type="button"
                  className={`chip ${activeVoice === name ? 'active' : ''}`}
                  aria-pressed={activeVoice === name}
                  onClick={() => onFilter({ voice: name })}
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
              {filteredSongs.map(({ song, lyric }) => {
                const singer = findVocalist(song, activeVoice);
                return (
                  <SongRow
                    key={song.id}
                    title={song.title}
                    songKey={singer?.key || song.originalKey}
                    detail={
                      <>
                        {lyric ? `“${lyric}”` : song.artist}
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
            {pendingSongs.length > 0 && (
              <FilterChoice
                label="Pendientes de corregir"
                value={pending}
                onChange={(value) => onFilter({ pending: value })}
                options={[
                  ['', 'Todas las canciones'],
                  ['any', 'Solo pendientes'],
                  ['incomplete', 'Incompletas'],
                  ['review', 'Para revisar'],
                ]}
              />
            )}
            <FilterChoice
              label="Voz principal"
              value={activeVoice}
              onChange={(voice) => onFilter({ voice })}
              options={[['', 'Todas'], ...voiceOptions.map((v): [string, string] => [v, v])]}
              empty={`Todavía ninguna canción tiene voz principal. ${howToLabel}`}
            />
            <FilterChoice
              label="Temática"
              value={activeTag}
              onChange={(tag) => onFilter({ tag })}
              options={[['', 'Todas'], ...tagOptions.map((t): [string, string] => [t, t])]}
              empty={`Todavía ninguna canción tiene temáticas. ${howToLabel}`}
            />
            <FilterChoice
              label="Tempo"
              value={tempoFilter}
              onChange={(tempo) => onFilter({ tempo })}
              options={[
                ['all', 'Todas'],
                ['rapida', 'Rápidas'],
                ['lenta', 'Lentas'],
              ]}
            />
            <FilterChoice
              label="Orden"
              value={sortBy}
              onChange={(value) => onFilter({ sortBy: value })}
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
      <dialog
        ref={dialogRef}
        aria-labelledby="song-modal-title"
        className={original.pages.length > 0 ? 'with-original' : undefined}
        onClose={() => setSheetShown(false)}
      >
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

          <SongSearch
            key={formOpen}
            title={title}
            artist={artist}
            lyrics={lyricsChords}
            onPick={(song) => {
              setTitle(song.title);
              setArtist(song.artist);
              setLyricsChords(song.lyrics);
              if (!youtubeUrl.trim()) setYoutubeUrl(song.youtubeUrl);
            }}
            onPasteChords={(sheet) => {
              setLyricsChords(sheet.lyrics);
              if (sheet.key) setOriginalKey(sheet.key);
            }}
          >
            <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
              <FileUp size={13} /> Archivo .cho/.txt
              <input
                type="file"
                accept=".cho,.chopro,.crd,.txt"
                onChange={handleImportChordProFile}
                style={{ display: 'none' }}
              />
            </label>
          </SongSearch>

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

            {withoutMark(title) !== title.trim() && (
              <div className="surface-tinted row-between" style={{ padding: '10px 12px' }}>
                <span style={{ fontSize: '0.9375rem' }}>Está marcada como pendiente.</span>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setTitle(withoutMark(title))}
                >
                  <Check size={16} /> Ya la corregí
                </button>
              </div>
            )}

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

            <SongLabelFields
              songKey={originalKey}
              vocalists={vocalists}
              onChangeVocalists={setVocalists}
              tags={tags}
              onChangeTags={setTags}
              tagInput={tagInput}
              onChangeTagInput={setTagInput}
            />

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
              <div className="beside-original">
                {sheetShown && original.pages.length > 0 && (
                  <SheetPages
                    key={formOpen}
                    pages={original.pages}
                    fresh={newPages}
                    tools={<AddSheetPages count={original.pages.length} onAdd={original.add} />}
                    onTurn={original.turn}
                    onRemove={original.remove}
                  />
                )}
                <textarea
                  id="s-lyrics"
                  className="mono-input"
                  rows={8}
                  placeholder={`[Coro]\nA              E/G#\nAl que está sentado en el trono`}
                  value={lyricsChords}
                  onChange={(e) => setLyricsChords(e.target.value)}
                />
              </div>
            </div>

            {original.pages.length === 0 && (
              <div className="field" role="group" aria-label="Hoja original">
                <strong>Hoja original (opcional)</strong>
                <span className="muted" style={{ fontSize: '0.9375rem' }}>
                  Agrega la foto o el PDF para copiar la letra con la hoja a la vista.
                </span>
                <div className="row-wrap">
                  <AddSheetPages key={formOpen} count={0} onAdd={original.add} />
                </div>
              </div>
            )}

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

            <BusyButton
              type="submit"
              className="btn btn-primary btn-block"
              busy={saving}
              busyLabel="Guardando..."
            >
              Guardar canción
            </BusyButton>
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
  empty,
  onChange,
}: {
  label: string;
  value: T;
  options: [T, string][];
  /** Shown instead of the options when the only one is "all". */
  empty?: string;
  onChange: (value: T) => void;
}) {
  return (
    <div className="stack-sm" role="group" aria-label={label}>
      <strong>{label}</strong>
      {empty && options.length === 1 ? (
        <p className="muted" style={{ margin: 0, fontSize: '0.9375rem' }}>
          {empty}
        </p>
      ) : (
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
      )}
    </div>
  );
}
