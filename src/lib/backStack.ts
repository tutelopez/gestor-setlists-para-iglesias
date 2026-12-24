/** What the stack needs from `window.history`. */
export interface BackHistory {
  readonly state: unknown;
  pushState(state: unknown, unused: string): void;
  go(delta: number): void;
}

export interface BackLayer {
  close: () => void;
}

const depthOf = (state: unknown): number => {
  const depth = (state as { backDepth?: unknown } | null)?.backDepth;
  return typeof depth === 'number' ? depth : 0;
};

/**
 * Keeps one history entry for each screen open over the home one, so that the Back button of the
 * device closes the last one instead of leaving the app. `later` runs its callback once the
 * current changes are on screen.
 */
export function createBackStack(history: BackHistory, later: (run: () => void) => void) {
  const layers: BackLayer[] = [];
  let depth = depthOf(history.state); // After a reload the browser keeps its entries
  let rewinding = false;
  let scheduled = false;

  const sync = () => {
    scheduled = false;
    if (rewinding) return;
    while (depth < layers.length) {
      depth += 1;
      history.pushState({ backDepth: depth }, '');
    }
    if (depth > layers.length) {
      rewinding = true;
      history.go(layers.length - depth);
    }
  };

  // Waits, so that a screen that replaces another one takes over its entry
  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    later(sync);
  };

  return {
    /** How many screens Back can close. */
    depth: () => depth,

    /** Adds an open screen; the returned function removes it once it is closed. */
    open(layer: BackLayer): () => void {
      layers.push(layer);
      schedule();
      return () => {
        const index = layers.indexOf(layer);
        if (index >= 0) layers.splice(index, 1);
        schedule();
      };
    },

    /** Call on `popstate`. `closeDialog` closes the dialog on top, if there is one. */
    onPop(state: unknown, closeDialog: () => boolean): void {
      depth = depthOf(state);
      if (rewinding) {
        rewinding = false;
      } else if (depth < layers.length && !closeDialog()) {
        for (const layer of layers.slice(depth).reverse()) layer.close();
      }
      schedule();
    },
  };
}
