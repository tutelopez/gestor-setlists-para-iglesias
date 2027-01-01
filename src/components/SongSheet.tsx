import { Camera, FileUp, RotateCw, Trash2, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { useApp } from '../context/AppContext';
import { readSheetFiles, SheetFileError, turnPage } from '../lib/readSheetFiles';
import { MAX_SHEET_PAGES, type NewSheetPage } from '../lib/sheetPages';
import { readPage } from '../lib/sheetStore';
import { MAX_ZOOM, useSheetZoom } from '../lib/useSheetZoom';
import type { Song } from '../types';
import { BusyButton, Spinner } from './Busy';

/** As a data: address, because the headers of firebase.json don't allow pictures from blob: */
function toDataUrl(image: Uint8Array): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(new Blob([image as BlobPart], { type: 'image/jpeg' }));
  });
}

function PageImage({ id, image, label }: { id: string; image?: Uint8Array; label: string }) {
  const { offline } = useApp();
  const [url, setUrl] = useState('');
  const [problem, setProblem] = useState<'missing' | 'failed' | null>(null);

  // `offline`: what could not be downloaded is tried again when the connection returns
  useEffect(() => {
    if (url) return;
    let closed = false;
    setProblem(null);
    void (async () => {
      try {
        const found = image ?? (await readPage(id));
        const next = found && (await toDataUrl(found));
        if (closed) return;
        if (next) setUrl(next);
        else setProblem('missing');
      } catch {
        if (!closed) setProblem('failed');
      }
    })();
    return () => {
      closed = true;
    };
  }, [id, image, offline, url]);

  if (url) return <img src={url} alt={label} draggable={false} />;
  return (
    <div className="song-sheet-wait" role="status">
      {problem === 'missing' ? (
        'Esta hoja ya no está guardada.'
      ) : problem ? (
        'Esta hoja no está en el dispositivo. Ábrela una vez con internet.'
      ) : (
        <>
          <Spinner size={28} /> Abriendo la hoja...
        </>
      )}
    </div>
  );
}

/** The pages one below the other, in a box that scrolls and zooms on its own. */
export function SheetPages({
  pages,
  fresh = [],
  tools,
  onRemove,
  onTurn,
}: {
  pages: string[];
  /** Pages that are not saved yet. */
  fresh?: NewSheetPage[];
  tools?: ReactNode;
  onRemove?: (id: string) => unknown;
  onTurn?: (id: string, turned: NewSheetPage) => Promise<unknown> | void;
}) {
  const { showToast } = useApp();
  const turn = async (id: string) => {
    try {
      const image = fresh.find((p) => p.id === id)?.image ?? (await readPage(id));
      if (image) await onTurn?.(id, await turnPage(image));
    } catch {
      showToast('No se pudo girar la hoja.', 'err');
    }
  };
  const { boxRef, zoom, zoomTo } = useSheetZoom();
  return (
    <div className="song-sheet">
      <div className="song-sheet-tools">
        <div className="stepper" role="group" aria-label="Tamaño de la hoja">
          <button
            type="button"
            aria-label="Achicar la hoja"
            disabled={zoom <= 1}
            onClick={() => zoomTo(zoom / 1.5)}
          >
            <ZoomOut size={20} />
          </button>
          <button
            type="button"
            aria-label="Agrandar la hoja"
            disabled={zoom >= MAX_ZOOM}
            onClick={() => zoomTo(zoom * 1.5)}
          >
            <ZoomIn size={20} />
          </button>
        </div>
        {tools}
      </div>
      <div
        ref={boxRef}
        className="song-sheet-box"
        tabIndex={0}
        role="region"
        aria-label="Hoja original"
        onDoubleClick={(e) => zoomTo(zoom > 1 ? 1 : 2, e.clientX, e.clientY)}
      >
        <div className="song-sheet-pages" style={{ width: `${zoom * 100}%` }}>
          {pages.map((id, i) => {
            const label = pages.length > 1 ? `Hoja ${i + 1} de ${pages.length}` : 'Hoja original';
            return (
              <figure key={id}>
                <PageImage id={id} image={fresh.find((p) => p.id === id)?.image} label={label} />
                {(onTurn || onRemove) && (
                  <figcaption>
                    {onTurn && (
                      <BusyButton
                        className="btn btn-sm"
                        aria-label={`Girar ${label.toLowerCase()}`}
                        icon={<RotateCw size={16} />}
                        onClick={() => turn(id)}
                      >
                        Girar
                      </BusyButton>
                    )}
                    {onRemove && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        aria-label={`Quitar ${label.toLowerCase()}`}
                        onClick={() => onRemove(id)}
                      >
                        <Trash2 size={16} /> Quitar
                      </button>
                    )}
                  </figcaption>
                )}
              </figure>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** Buttons to take a photo or choose files. They wait until `onAdd` has saved the pages. */
export function AddSheetPages({
  count,
  onAdd,
}: {
  /** How many pages the song already has. */
  count: number;
  onAdd: (pages: NewSheetPage[]) => unknown;
}) {
  const { showToast } = useApp();
  const [busy, setBusy] = useState(false);
  const room = MAX_SHEET_PAGES - count;

  const add = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    setBusy(true);
    try {
      await onAdd(await readSheetFiles(files, room));
    } catch (err) {
      console.warn('Hoja original:', err);
      showToast(err instanceof SheetFileError ? err.message : 'No se pudo guardar la hoja.', 'err');
    } finally {
      setBusy(false);
    }
  };

  if (busy) {
    return (
      <span className="song-sheet-busy" role="status">
        <Spinner /> Guardando la hoja...
      </span>
    );
  }
  if (room <= 0) return null;
  return (
    <>
      <label className="btn btn-sm btn-tinted file-btn">
        <Camera size={18} /> Foto
        <input type="file" accept="image/*" capture="environment" onChange={add} />
      </label>
      <label className="btn btn-sm btn-tinted file-btn">
        <FileUp size={18} /> Archivo
        <input
          type="file"
          accept="image/*,application/pdf,.pdf"
          multiple
          onChange={add}
        />
      </label>
    </>
  );
}

/** What a leader can do with the pages of a song that is already in the repertoire. */
export function useSongSheet(songId: string | undefined) {
  const { songs, addSheetPages, removeSheetPage, showToast } = useApp();
  const pages = songs.find((s) => s.id === songId)?.sheetPages || [];
  return {
    pages,
    add: async (added: NewSheetPage[]) => {
      if (!songId) return;
      await addSheetPages(songId, added);
      showToast('Hoja guardada en la canción');
    },
    turn: async (id: string, turned: NewSheetPage) => {
      if (songId) await removeSheetPage(songId, id, turned);
    },
    remove: async (id: string) => {
      if (!songId || !window.confirm('¿Quitar esta hoja de la canción? No se puede deshacer.')) return;
      try {
        await removeSheetPage(songId, id);
        showToast('Hoja quitada', 'info');
      } catch {
        showToast('No se pudo quitar la hoja.', 'err');
      }
    },
  };
}

/** The original sheet in the whole screen; leaders can also add and remove pages. */
export function SongSheetViewer({
  song,
  canEdit,
  onClose,
}: {
  song: Song;
  canEdit: boolean;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { pages, add, turn, remove } = useSongSheet(song.id);

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  const adding = canEdit && <AddSheetPages count={pages.length} onAdd={add} />;
  return (
    <dialog
      ref={ref}
      className="song-sheet-viewer"
      aria-label={`Hoja original de ${song.title}`}
      onCancel={(e) => {
        if (e.target !== ref.current) return; // A file picker inside was cancelled
        e.preventDefault();
        onClose();
      }}
    >
      <div className="row-between song-sheet-head">
        <h2>{song.title}</h2>
        <button type="button" className="icon-circle-btn" aria-label="Cerrar" onClick={onClose}>
          <X size={24} />
        </button>
      </div>
      {pages.length > 0 ? (
        <SheetPages
          pages={pages}
          tools={adding}
          onTurn={canEdit ? turn : undefined}
          onRemove={canEdit ? remove : undefined}
        />
      ) : (
        <div className="song-sheet-empty">
          <p className="muted">
            {canEdit
              ? 'Saca una foto de la hoja de papel o elige un PDF. El equipo la verá dentro de la canción.'
              : 'Esta canción no tiene hoja original.'}
          </p>
          <div className="row-wrap">{adding}</div>
        </div>
      )}
    </dialog>
  );
}
