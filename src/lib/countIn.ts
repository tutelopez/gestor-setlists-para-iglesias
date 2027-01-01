export const BAR_BEATS = [2, 3, 4, 6];
const USUAL_BEATS = 4;
/** Less than this and the first beat would sound cut */
const HEAD_START_MS = 250;

/**
 * When each beat of the count falls, by the clock that the devices share. They are beats of the
 * same metronome, so the lamp of every device goes on in time with the count and after it.
 */
export function countInBeats(now: number, intervalMs: number, beats: number): number[] {
  const first = Math.ceil((now + HEAD_START_MS) / intervalMs) * intervalMs;
  return Array.from({ length: beats }, (_, i) => first + i * intervalMs);
}

const BEATS_KEY = 'ipc_bar_beats_v1';

function savedBeats(): Record<string, number> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(BEATS_KEY) || '{}');
    return saved && typeof saved === 'object' ? (saved as Record<string, number>) : {};
  } catch {
    return {};
  }
}

/** How many beats a bar of this song has, as it was chosen in this device. */
export function barBeatsOf(songId: string): number {
  const beats = savedBeats()[songId];
  return BAR_BEATS.includes(beats) ? beats : USUAL_BEATS;
}

export function saveBarBeats(songId: string, beats: number) {
  const { [songId]: _, ...others } = savedBeats();
  try {
    localStorage.setItem(
      BEATS_KEY,
      JSON.stringify(beats === USUAL_BEATS ? others : { ...others, [songId]: beats })
    );
  } catch {
    // It lasts until the song changes
  }
}
