import { Download } from 'lucide-react';
import { Sheet } from './Sheet';

/** Chrome on Android tells; other browsers don't, and then the text says only what is certain. */
function usesMobileData(): boolean {
  const { connection } = navigator as Navigator & { connection?: { type?: string } };
  return connection?.type === 'cellular';
}

/** Before the only download of "Seguir la voz": it is large, and may cost the person money. */
export function VoiceDownloadSheet({ onAnswer }: { onAnswer: (accepted: boolean) => void }) {
  return (
    <Sheet title="Descargar para seguir la voz" onClose={() => onAnswer(false)}>
      <p style={{ margin: 0 }}>
        Son 40 MB y se descargan una sola vez en este dispositivo. Después funciona sin internet.
      </p>
      <p style={{ margin: 0, fontWeight: 600 }}>
        {usesMobileData()
          ? 'Ahora estás usando datos móviles. Conviene conectarte a wifi.'
          : 'Conviene usar wifi.'}
      </p>
      <button type="button" className="btn btn-primary btn-block" onClick={() => onAnswer(true)}>
        <Download size={20} /> Descargar 40 MB
      </button>
      <button type="button" className="btn btn-tinted btn-block" onClick={() => onAnswer(false)}>
        Ahora no
      </button>
    </Sheet>
  );
}
