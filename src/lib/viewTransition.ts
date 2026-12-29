import { flushSync } from 'react-dom';

export type TransitionDirection = 'forward' | 'backward' | 'fade';

type StartViewTransitionFn = (
  arg: (() => void) | { update: () => void; types?: string[] }
) => { finished?: Promise<void> };

/**
 * Runs a React state update inside a native directional View Transition when supported,
 * falling back cleanly to an immediate update in unsupported browsers or reduced-motion mode.
 */
export function runViewTransition(
  updateDOM: () => void,
  direction: TransitionDirection = 'fade'
): void {
  if (typeof document === 'undefined') {
    updateDOM();
    return;
  }

  const reduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const startVT = (document as unknown as { startViewTransition?: StartViewTransitionFn })
    .startViewTransition;

  if (reduced || typeof startVT !== 'function') {
    updateDOM();
    return;
  }

  try {
    startVT.call(document, {
      update: () => {
        flushSync(updateDOM);
      },
      types: [direction],
    });
  } catch {
    updateDOM();
  }
}
