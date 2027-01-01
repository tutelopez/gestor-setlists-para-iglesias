import { useCallback, useEffect, useRef, useState } from 'react';
import { countInBeats } from './countIn';
import { sharedNow } from './sharedClock';
import { playClick, soundReady } from './sound';

interface CountInOptions {
  /** A change of song or tempo leaves the count without sense. */
  songId: string;
  bpm: number;
  onError: () => void;
}

/** One bar that is counted aloud, with its numbers on screen, before the song starts. */
export function useCountIn({ songId, bpm, onError }: CountInOptions) {
  /** The beat being counted; 0 while the first one is about to come. */
  const [beat, setBeat] = useState<number | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const quietUntilRef = useRef(0);

  const cancel = useCallback(() => {
    stopRef.current?.();
    stopRef.current = null;
    quietUntilRef.current = 0;
    setBeat(null);
  }, []);

  const start = async (beats: number) => {
    cancel();
    let stopped = false;
    const timers: number[] = [];
    const clicks: OscillatorNode[] = [];
    stopRef.current = () => {
      stopped = true;
      timers.forEach((timer) => window.clearTimeout(timer));
      clicks.forEach((click) => click.stop());
    };
    setBeat(0);
    try {
      const ctx = await soundReady();
      if (stopped) return;
      const interval = 60000 / bpm;
      const now = sharedNow();
      const times = countInBeats(now, interval, beats);
      // The metronome keeps quiet until just before the first beat of the song
      quietUntilRef.current = times[beats - 1] + interval / 2;
      times.forEach((time, i) => {
        clicks.push(
          playClick(ctx, { inSeconds: (time - now) / 1000, accent: i === 0, volume: 0.4 })
        );
        timers.push(window.setTimeout(() => setBeat(i + 1), time - now));
      });
      timers.push(window.setTimeout(cancel, times[beats - 1] + interval - now));
    } catch {
      if (stopped) return;
      cancel();
      onError();
    }
  };

  useEffect(() => cancel, [songId, bpm, cancel]);

  /** Whether the count already sounds, so that the metronome doesn't sound on top of it. */
  const isCounting = useCallback(() => sharedNow() < quietUntilRef.current, []);

  return { beat, start, cancel, isCounting };
}
