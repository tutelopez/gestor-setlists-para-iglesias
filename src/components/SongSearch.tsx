import { useState, type ReactNode } from 'react';
import { ClipboardPaste, ExternalLink } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  chordSites,
  findLyrics,
  hasChords,
  readPastedSheet,
  searchSongs,
  type FoundSong,
  type PastedSheet,
} from '../lib/songSearch';
import { BusyButton, useBusy } from './Busy';

interface SongSearchProps {
  /** What the form has so far: it is searched when the box is empty. */
  title: string;
  artist: string;
  lyrics: string;
  onPick: (song: { title: string; artist: string; lyrics: string; youtubeUrl: string }) => void;
  onPasteChords: (sheet: PastedSheet) => void;
  /** More ways to bring the chords. */
  children?: ReactNode;
}

/** Fills in a new song from the internet: its data and lyrics here, its chords by copy and paste. */
export function SongSearch({
  title,
  artist,
  lyrics,
  onPick,
  onPasteChords,
  children,
}: SongSearchProps) {
  const { showToast } = useApp();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<FoundSong[]>([]);
  const [message, setMessage] = useState('');
  const [searching, runSearch] = useBusy();
  const [picking, runPick] = useBusy();

  const typed = query.trim() || `${title} ${artist}`.trim();
  const sites = title.trim() ? chordSites(title, artist) : chordSites(query, '');

  const search = async () => {
    if (!typed) {
      setMessage('Escribe el título o el artista.');
      return;
    }
    setMessage('');
    setResults([]);
    try {
      const found = await runSearch(() => searchSongs(typed));
      setResults(found);
      if (!found.length) setMessage('No apareció. Prueba solo con el título, o cárgala a mano.');
    } catch {
      setMessage('No se pudo buscar. Revisa la conexión e intenta de nuevo.');
    }
  };

  const pick = (song: FoundSong) =>
    runPick(async () => {
      const keep = hasChords(lyrics);
      const found = keep ? '' : await findLyrics(song);
      onPick({
        title: song.title,
        artist: song.artist,
        lyrics: found || lyrics,
        youtubeUrl: `https://www.youtube.com/results?search_query=${encodeURIComponent(
          `${song.title} ${song.artist}`
        )}`,
      });
      setQuery('');
      setResults([]);
      setMessage(
        keep
          ? 'Datos completados. La letra y los acordes que ya tenías quedaron igual.'
          : found
            ? 'Datos y letra completados. Faltan los acordes.'
            : 'Datos completados. No encontramos la letra: puedes traerla junto con los acordes.'
      );
    });

  const paste = async () => {
    let copied: string;
    try {
      copied = await navigator.clipboard.readText();
    } catch {
      showToast('Mantén presionado el cuadro de la letra y toca Pegar.', 'info');
      return;
    }
    const sheet = readPastedSheet(copied);
    if (!sheet) {
      showToast('Lo que copiaste no tiene acordes.', 'info');
      return;
    }
    if (hasChords(lyrics) && !window.confirm('¿Reemplazar la letra y los acordes que ya están?')) {
      return;
    }
    onPasteChords(sheet);
    setMessage('');
    showToast(sheet.key ? `Acordes pegados. Tono: ${sheet.key}` : 'Acordes pegados');
  };

  return (
    <div className="surface-tinted stack-sm" role="search" aria-label="Buscar en internet">
      <strong>Buscar en internet</strong>
      <div className="row-wrap" style={{ flexWrap: 'nowrap' }}>
        <input
          type="search"
          aria-label="Título o artista"
          placeholder="Título o artista"
          enterKeyHint="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            // Inside a form, Enter would send it
            e.preventDefault();
            if (!searching) void search();
          }}
          style={{ flex: 1, minWidth: 0, minHeight: 44, background: 'var(--surface)' }}
        />
        <BusyButton className="btn btn-sm btn-soft" busy={searching} onClick={search}>
          Buscar
        </BusyButton>
      </div>

      {results.length > 0 && (
        <div className="list-group" style={{ maxHeight: 264, overflowY: 'auto' }}>
          {results.map((song) => (
            <BusyButton
              key={`${song.title}|${song.artist}`}
              className="list-row"
              disabled={picking}
              onClick={() => pick(song)}
            >
              <span className="list-row-main">
                <span className="list-row-title" style={{ display: 'block' }}>
                  {song.title}
                </span>
                <span className="list-row-sub" style={{ display: 'block' }}>
                  {song.artist}
                </span>
              </span>
              {song.lyrics && <span className="pill pill-accent">Con letra</span>}
            </BusyButton>
          ))}
        </div>
      )}

      <p className="muted" role="status" style={{ margin: 0, fontSize: '0.9rem' }}>
        {message}
      </p>

      <p className="muted" style={{ margin: 0, fontSize: '0.9rem' }}>
        Para los acordes: abre la canción en uno de estos sitios, copia la letra con acordes y
        vuelve a pegarla.
      </p>
      <div className="row-wrap" style={{ gap: 6 }}>
        {sites.map((site) => (
          <a
            key={site.name}
            href={site.href}
            target="_blank"
            rel="noreferrer"
            className="btn btn-sm"
          >
            <ExternalLink size={13} /> {site.name}
          </a>
        ))}
        <BusyButton
          className="btn btn-sm btn-soft"
          icon={<ClipboardPaste size={13} />}
          onClick={paste}
        >
          Pegar acordes
        </BusyButton>
        {children}
      </div>
    </div>
  );
}
