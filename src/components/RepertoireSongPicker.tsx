import { useId, useMemo, useState } from 'react';
import { Check, Search, X } from 'lucide-react';
import { isChordLine } from '../lib/chords';
import { normalizeText } from '../lib/vocals';
import type { Song } from '../types';

interface SongMatch {
  song: Song;
  rank: number;
  lyricSnippet?: string;
}

/** Finds a matching lyric line (skipping pure chord/section lines) for partial-lyric searches. */
function findLyricSnippet(lyricsChords: string, normalizedQuery: string): string | undefined {
  if (!lyricsChords || !normalizedQuery) return undefined;
  const lines = lyricsChords.split('\n');
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || /^\[.+\]$/.test(line) || isChordLine(line)) continue;
    if (normalizeText(line).includes(normalizedQuery)) {
      return line.length > 70 ? `${line.slice(0, 68).trimEnd()}…` : line;
    }
  }
  return undefined;
}

export function searchRepertoireSongs(songs: Song[], rawQuery: string): SongMatch[] {
  const q = normalizeText(rawQuery);
  if (!q) {
    return songs
      .slice()
      .sort((a, b) => a.title.localeCompare(b.title, 'es'))
      .map((song) => ({ song, rank: 10 }));
  }

  const matches: SongMatch[] = [];
  for (const song of songs) {
    const titleNorm = normalizeText(song.title);
    const artistNorm = normalizeText(song.artist);

    if (titleNorm.startsWith(q)) {
      matches.push({ song, rank: 1 });
    } else if (titleNorm.includes(q)) {
      matches.push({ song, rank: 2 });
    } else if (artistNorm.includes(q)) {
      matches.push({ song, rank: 3 });
    } else {
      const snippet = findLyricSnippet(song.lyricsChords, q);
      if (snippet) {
        matches.push({ song, rank: 4, lyricSnippet: snippet });
      }
    }
  }

  return matches.sort(
    (a, b) => a.rank - b.rank || a.song.title.localeCompare(b.song.title, 'es')
  );
}

interface RepertoireSongPickerProps {
  label?: string;
  songs: Song[];
  selectedSongId: string;
  onSelect: (song: Song) => void;
  placeholder?: string;
}

export function RepertoireSongPicker({
  label = 'Canción del repertorio',
  songs,
  selectedSongId,
  onSelect,
  placeholder = 'Buscar por título, artista o letra…',
}: RepertoireSongPickerProps) {
  const inputId = useId();
  const [query, setQuery] = useState('');
  const [picking, setPicking] = useState(!selectedSongId);

  const selectedSong = useMemo(
    () => songs.find((s) => s.id === selectedSongId) || null,
    [songs, selectedSongId]
  );

  const results = useMemo(() => searchRepertoireSongs(songs, query), [songs, query]);
  const showSuggestions = picking || !selectedSong || query.trim().length > 0;

  return (
    <div className="field">
      <label htmlFor={inputId}>{label}</label>

      {/* Selected song summary when user has picked one and isn't actively searching */}
      {selectedSong && !showSuggestions ? (
        <div className="list-group">
          <div className="list-row">
            <div className="list-row-main">
              <div className="list-row-title">{selectedSong.title}</div>
              <div className="list-row-sub">
                {selectedSong.artist} · Tono {selectedSong.originalKey}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-sm btn-tinted"
              onClick={() => {
                setQuery('');
                setPicking(true);
              }}
            >
              Cambiar
            </button>
          </div>
        </div>
      ) : (
        <div className="stack-sm" style={{ gap: 8 }}>
          <div style={{ position: 'relative' }}>
            <Search
              size={16}
              className="muted"
              style={{
                position: 'absolute',
                left: 12,
                top: '50%',
                transform: 'translateY(-50%)',
                pointerEvents: 'none',
              }}
            />
            <input
              id={inputId}
              type="search"
              autoComplete="off"
              placeholder={placeholder}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPicking(true);
              }}
              style={{ paddingLeft: 36, paddingRight: query ? 36 : 12 }}
            />
            {query && (
              <button
                type="button"
                aria-label="Limpiar búsqueda"
                onClick={() => setQuery('')}
                style={{
                  position: 'absolute',
                  right: 6,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  color: 'var(--muted)',
                  padding: 6,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                }}
              >
                <X size={15} />
              </button>
            )}
          </div>

          {results.length === 0 ? (
            <div className="surface-tinted muted" style={{ fontSize: '0.84rem', padding: '10px 12px' }}>
              No se encontraron canciones del repertorio con “{query.trim()}”.
            </div>
          ) : (
            <div
              className="list-group"
              role="listbox"
              aria-label="Sugerencias del repertorio"
              style={{ maxHeight: 220, overflowY: 'auto' }}
            >
              {results.slice(0, 15).map(({ song, lyricSnippet }) => {
                const isSelected = song.id === selectedSongId;
                return (
                  <button
                    key={song.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className="list-row"
                    onClick={() => {
                      onSelect(song);
                      setQuery('');
                      setPicking(false);
                    }}
                  >
                    <div className="list-row-main">
                      <div className="list-row-title">{song.title}</div>
                      <div className="list-row-sub">
                        {lyricSnippet ? `“…${lyricSnippet}”` : song.artist}
                      </div>
                    </div>
                    <div className="list-row-end" style={{ gap: 6 }}>
                      <span className="key-badge">{song.originalKey}</span>
                      {isSelected && <Check size={16} color="var(--accent-text)" />}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
