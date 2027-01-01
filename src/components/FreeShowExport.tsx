import { Download, MonitorUp } from 'lucide-react';
import { useState } from 'react';
import { useApp } from '../context/AppContext';
import { buildFreeShowProject, freeShowFileName } from '../lib/freeshow';
import type { ServicePlan } from '../types';
import { Sheet } from './Sheet';

/** Button that saves the setlist as a file for FreeShow, the program that projects the lyrics. */
export function FreeShowExport({ service }: { service: ServicePlan }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="icon-circle-btn no-print"
        aria-label="Enviar a FreeShow para proyectar la letra"
        onClick={() => setOpen(true)}
      >
        <MonitorUp size={20} />
      </button>
      {open && <FreeShowSheet service={service} onClose={() => setOpen(false)} />}
    </>
  );
}

function FreeShowSheet({ service, onClose }: { service: ServicePlan; onClose: () => void }) {
  const { songs, showToast } = useApp();
  const { file, withoutLyrics } = buildFreeShowProject(service, songs);
  const count = file.project.shows.length;

  const download = () => {
    // Not as JSON: some phones would add .json to the name, and FreeShow wouldn't find it
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(file)], { type: 'application/octet-stream' })
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = freeShowFileName(service);
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Archivo para FreeShow descargado', 'ok');
    onClose();
  };

  return (
    <Sheet title="Proyectar con FreeShow" onClose={onClose}>
      <p style={{ margin: 0 }}>
        {count === 1 ? 'La canción va' : `Las ${count} canciones van`} con la letra en diapositivas y
        en el orden del servicio, sin acordes ni notas.
      </p>
      {withoutLyrics.length > 0 && (
        <p className="pill-warn" style={{ margin: 0, padding: '10px 14px', borderRadius: 14 }}>
          Sin letra para proyectar: {withoutLyrics.join(', ')}.
        </p>
      )}
      <ol style={{ margin: 0, paddingLeft: 22, lineHeight: 1.6 }}>
        <li>Abre esta app en la computadora que proyecta y descarga el archivo ahí.</li>
        <li>Abre FreeShow y acepta importar el proyecto. Si no lo pregunta, arrastra el archivo a su ventana.</li>
      </ol>
      <p className="muted" style={{ margin: 0 }}>
        Si cambias la setlist, descárgalo otra vez: FreeShow actualiza las canciones sin repetirlas,
        y se pierde lo que hayas cambiado en ellas allí. FreeShow es gratis:{' '}
        <a href="https://freeshow.app" target="_blank" rel="noreferrer">
          freeshow.app
        </a>
      </p>
      <button
        type="button"
        className="btn btn-primary btn-block"
        disabled={count === 0}
        onClick={download}
      >
        <Download size={18} /> Descargar archivo
      </button>
    </Sheet>
  );
}
