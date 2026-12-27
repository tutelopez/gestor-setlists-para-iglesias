import type { StageQueueContext } from '../lib/stageQueue';
import type { Song } from '../types';
import { Sheet } from './Sheet';
import { LeadPill } from './SongRow';

interface LiveSetlistSheetProps {
  title: string;
  queue: StageQueueContext;
  songs: Map<string, Song>;
  /** Key on screen, which may not be the one saved in the setlist. */
  currentKey: string;
  /** What else happens when another song is opened. */
  hint?: string;
  onPick: (index: number) => void;
  onClose: () => void;
}

/** The whole setlist over the atril, with the open song standing out. */
export function LiveSetlistSheet({
  title,
  queue,
  songs,
  currentKey,
  hint,
  onPick,
  onClose,
}: LiveSetlistSheetProps) {
  return (
    <Sheet title={title} onClose={onClose}>
      {hint && (
        <p className="muted" style={{ margin: 0, fontSize: '0.9rem' }}>
          {hint}
        </p>
      )}
      <ol className="live-setlist">
        {queue.items.map((item, index) => {
          const song = songs.get(item.songId);
          if (!song) return null;
          const isCurrent = index === queue.index;
          const songKey = isCurrent ? currentKey : item.key;
          return (
            <li key={`${item.songId}-${index}`}>
              <button
                type="button"
                className={`list-row ${isCurrent ? 'current' : ''}`}
                aria-current={isCurrent || undefined}
                // Focusing it also brings it into view in a long setlist
                data-autofocus={isCurrent || undefined}
                onClick={() => {
                  onClose();
                  if (!isCurrent) onPick(index);
                }}
              >
                <span className="live-setlist-number">{index + 1}</span>
                <span className="list-row-main">
                  <span className="list-row-title">{song.title}</span>
                  {item.leadVocal && (
                    <span className="row-wrap" style={{ marginTop: 5 }}>
                      <LeadPill name={item.leadVocal} />
                    </span>
                  )}
                </span>
                <span className="key-badge" aria-label={`Tono ${songKey}`}>
                  {songKey}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </Sheet>
  );
}
