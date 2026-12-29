import { useState } from 'react';
import { Cable } from 'lucide-react';
import type { useVoiceFollow } from '../lib/useVoiceFollow';
import { AudioInputSheet } from './AudioInputSheet';

type Voice = ReturnType<typeof useVoiceFollow>;

/** What "Seguir la voz" is doing, over the lyrics. */
export function VoiceBar({ voice }: { voice: Voice }) {
  const [choosing, setChoosing] = useState(false);
  const isDownloading = voice.download !== null && voice.download < 100;

  return (
    <div className="live-bar no-print">
      <div className="voice-status">
        <span role="status">
          {voice.state === 'listening'
            ? 'Escuchando la voz. El audio no sale de este dispositivo'
            : isDownloading
              ? 'Descargando. Quédate en esta canción hasta que termine'
              : 'Preparando la escucha...'}
        </span>
        {isDownloading && (
          <div className="voice-progress">
            <progress max={100} value={voice.download ?? 0} aria-label="Descarga" />
            <span>{voice.download} %</span>
          </div>
        )}
        {voice.state === 'listening' && (
          <button type="button" className="voice-input" onClick={() => setChoosing(true)}>
            <Cable size={18} style={{ flexShrink: 0 }} />
            Entrada: {voice.input?.name ?? 'automática'}
          </button>
        )}
      </div>
      <button type="button" className="btn btn-sm btn-ink" onClick={voice.stop}>
        Parar
      </button>
      {choosing && voice.state === 'listening' && (
        <AudioInputSheet voice={voice} onClose={() => setChoosing(false)} />
      )}
    </div>
  );
}

/** Always in view, over the controls: the sheet has stopped, and this is why. */
export function VoiceUnclear({ voice }: { voice: Voice }) {
  const [choosing, setChoosing] = useState(false);
  if (voice.state !== 'listening' || voice.isClear) return null;
  return (
    <>
      <div className="live-bar">
        <span role="status" className="voice-status">
          No distingo la voz. Acércate a quien canta
        </span>
        <button type="button" className="btn btn-sm btn-ink" onClick={() => setChoosing(true)}>
          <Cable size={18} />
          Entrada
        </button>
      </div>
      {choosing && <AudioInputSheet voice={voice} onClose={() => setChoosing(false)} />}
    </>
  );
}
