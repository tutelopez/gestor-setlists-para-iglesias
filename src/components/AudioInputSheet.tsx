import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { describeLevel, levelPercent, type AudioInput, type SoundLevel } from '../lib/audioInput';
import type { useVoiceFollow } from '../lib/useVoiceFollow';
import { Sheet } from './Sheet';

const LEVELS: Record<SoundLevel, string> = {
  none: 'No entra sonido. Canta o sube el volumen',
  good: 'Entra sonido',
  loud: 'Entra muy fuerte. Baja el volumen en la consola o en la interfaz',
};
/** The words change slowly enough to be read; the bar follows the sound. */
const METER_MS = 100;
const WORDS_EVERY = 10;

/** Browsers may ignore the choice without saying so: the bar is what shows that it works. */
function SoundMeter({ peak }: { peak: () => number }) {
  const [percent, setPercent] = useState(0);
  const [level, setLevel] = useState<SoundLevel>('none');

  useEffect(() => {
    let loudest = 0;
    let turn = 0;
    const timer = window.setInterval(() => {
      const now = peak();
      loudest = Math.max(loudest, now);
      // It rises at once and falls slowly, like the ones of a mixer
      setPercent((shown) => Math.max(levelPercent(now), shown - 8));
      if (++turn % WORDS_EVERY === 0) {
        setLevel(describeLevel(loudest));
        loudest = 0;
      }
    }, METER_MS);
    return () => window.clearInterval(timer);
  }, [peak]);

  return (
    <div>
      <div className="voice-progress">
        <progress max={100} value={percent} aria-label="Volumen que entra" />
      </div>
      <p role="status" style={{ margin: '8px 0 0', fontWeight: 600 }}>
        {LEVELS[level]}
      </p>
    </div>
  );
}

export function AudioInputSheet({
  voice,
  onClose,
}: {
  voice: Pick<ReturnType<typeof useVoiceFollow>, 'inputs' | 'input' | 'chooseInput' | 'peak'>;
  onClose: () => void;
}) {
  const [peak] = useState(() => voice.peak);
  const row = (input: AudioInput | null, title: string, detail?: string) => {
    const isChosen = (voice.input?.id ?? null) === (input?.id ?? null);
    return (
      <button
        key={input?.id ?? 'auto'}
        type="button"
        role="radio"
        aria-checked={isChosen}
        className="list-row"
        style={{ paddingInline: 0 }}
        onClick={() => {
          if (!isChosen) voice.chooseInput(input);
        }}
      >
        <span className="list-row-main">
          <span className="list-row-title">{title}</span>
          {detail && (
            <span className="list-row-sub" style={{ display: 'block' }}>
              {detail}
            </span>
          )}
        </span>
        {isChosen && <Check size={22} />}
      </button>
    );
  };

  return (
    <Sheet title="Entrada de audio" onClose={onClose}>
      <SoundMeter peak={peak} />
      <div role="radiogroup" aria-label="Entrada de audio">
        {row(null, 'Automática', 'La elige el dispositivo. Casi siempre usa la interfaz al conectarla')}
        {voice.inputs.map((input) => row(input, input.name))}
      </div>
      <p className="muted" style={{ margin: 0 }}>
        Para saber cuál escucha, toca con el dedo el micrófono del dispositivo: si la barra salta, es
        ese.
      </p>
    </Sheet>
  );
}
