import { useEffect } from 'react';

/** Keeps the screen on while the component is shown. */
export function useScreenOn() {
  useEffect(() => {
    if (!navigator.wakeLock) return;
    let lock: WakeLockSentinel | null = null;
    let done = false;
    // The browser lets go of it when the app is left, so it is asked for again on return
    const keepOn = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (done) void next.release();
        else lock = next;
      } catch {
        // Low battery mode does not allow it
      }
    };
    void keepOn();
    document.addEventListener('visibilitychange', keepOn);
    return () => {
      done = true;
      document.removeEventListener('visibilitychange', keepOn);
      void lock?.release();
    };
  }, []);
}
