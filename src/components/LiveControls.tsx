import { Check, Hand, Mic, Radio } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { LiveSection, LiveSessions } from '../lib/live';
import type { LiveGuide } from '../types';
import { Sheet } from './Sheet';

export const GUIDE_NAMES: Record<LiveGuide, string> = { leader: 'Líder', media: 'Multimedia' };

/** What moves the lyrics in this device while it follows someone. */
export type LyricsMode = 'guide' | 'voice' | 'manual';

/** The parts of the song, for whoever directs: a tap takes the whole team there. */
export function LiveSections({
  sections,
  current,
  onPick,
}: {
  sections: LiveSection[];
  current: number;
  onPick: (index: number) => void;
}) {
  const rowRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = rowRef.current;
    const chip = row?.children[current] as HTMLElement | undefined;
    if (!row || !chip) return;
    row.scrollTo({ left: chip.offsetLeft - row.clientWidth / 3, behavior: 'smooth' });
  }, [current]);
  if (!sections.length) return null;
  return (
    <div ref={rowRef} className="live-sections" role="group" aria-label="Llevar a todos a una parte">
      {sections.map((section, i) => (
        <button
          key={section.index}
          type="button"
          className={`chip tinted ${i === current ? 'active' : ''}`}
          aria-current={i === current || undefined}
          onClick={() => onPick(section.index)}
        >
          {section.label}
        </button>
      ))}
    </div>
  );
}

function Choice({
  icon: Icon,
  title,
  detail,
  chosen,
  disabled,
  onChoose,
}: {
  icon: typeof Radio;
  title: string;
  detail: string;
  chosen: boolean;
  disabled?: boolean;
  onChoose: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={chosen}
      className="list-row"
      style={{ paddingInline: 0, opacity: disabled ? 0.5 : undefined }}
      disabled={disabled}
      onClick={onChoose}
    >
      <span className="row-icon">
        <Icon size={20} />
      </span>
      <span className="list-row-main">
        <span className="list-row-title">{title}</span>
        <span className="list-row-sub" style={{ display: 'block' }}>
          {detail}
        </span>
      </span>
      {chosen && <Check size={22} color="var(--accent-text)" />}
    </button>
  );
}

/** Who this device follows, and what moves its lyrics. */
export function FollowSheet({
  sessions,
  mine,
  following,
  onFollow,
  lyricsMode,
  canUseVoice,
  onLyricsMode,
  onClose,
}: {
  sessions: LiveSessions;
  /** What this device is directing as, which it can't follow. */
  mine: LiveGuide | null;
  following: LiveGuide | null;
  onFollow: (guide: LiveGuide | null) => void;
  lyricsMode: LyricsMode;
  canUseVoice: boolean;
  onLyricsMode: (mode: LyricsMode) => void;
  onClose: () => void;
}) {
  const guides = (['leader', 'media'] as const).filter((guide) => guide !== mine);
  return (
    <Sheet title="Seguir en vivo" onClose={onClose}>
      <div role="radiogroup" aria-label="A quién seguir">
        {guides.map((guide) => {
          const session = sessions[guide];
          return (
            <Choice
              key={guide}
              icon={Radio}
              title={GUIDE_NAMES[guide]}
              detail={
                session?.active
                  ? `${session.leaderName}. Te cambia la canción y te mueve la letra`
                  : 'Ahora no está en vivo'
              }
              disabled={!session?.active}
              chosen={following === guide}
              onChoose={() => onFollow(guide)}
            />
          );
        })}
      </div>
      {following && !mine && (
        <>
          <strong id="lyrics-mode">Qué mueve tu letra</strong>
          <div role="radiogroup" aria-labelledby="lyrics-mode">
            <Choice
              icon={Radio}
              title={following === 'media' ? 'Multimedia' : 'El líder'}
              detail="Tu letra va donde va la suya"
              chosen={lyricsMode === 'guide'}
              onChoose={() => onLyricsMode('guide')}
            />
            {canUseVoice && (
              <Choice
                icon={Mic}
                title="Mi micrófono"
                detail="Este dispositivo escucha la voz por su cuenta"
                chosen={lyricsMode === 'voice'}
                onChoose={() => onLyricsMode('voice')}
              />
            )}
            <Choice
              icon={Hand}
              title="Yo, a mano"
              detail="Solo te cambia la canción y el tono"
              chosen={lyricsMode === 'manual'}
              onChoose={() => onLyricsMode('manual')}
            />
          </div>
        </>
      )}
      {following && (
        <button
          type="button"
          className="btn btn-tinted btn-block"
          onClick={() => {
            onFollow(null);
            onClose();
          }}
        >
          Dejar de seguir
        </button>
      )}
    </Sheet>
  );
}
