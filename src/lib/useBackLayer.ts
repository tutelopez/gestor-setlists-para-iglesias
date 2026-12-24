import { useEffect, useRef } from 'react';
import { createBackStack } from './backStack';

const stack = createBackStack(window.history, (run) =>
  window.setTimeout(() => {
    run();
    stopWatching();
    watchUntouched();
  }, 0)
);

/** Chrome closes dialogs with Back on its own; other browsers go back in the history instead. */
function closeTopDialog(): boolean {
  const dialog = Array.from(document.querySelectorAll<HTMLDialogElement>('dialog[open]')).pop();
  if (!dialog) return false;
  if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close();
  return true;
}

window.addEventListener('popstate', (e) => stack.onPop(e.state, closeTopDialog));

interface Watcher extends EventTarget {
  destroy(): void;
}
const CloseWatcher = (window as { CloseWatcher?: new () => Watcher }).CloseWatcher;
let watcher: Watcher | undefined;

/**
 * Until the person touches the screen, Chrome skips the entries the app adds to the history, so
 * Back would leave the app from a service opened by a notice. Until then Back is caught here.
 */
function watchUntouched() {
  if (!CloseWatcher || watcher || navigator.userActivation?.hasBeenActive) return;
  if (stack.depth() === 0) return;
  watcher = new CloseWatcher();
  watcher.addEventListener('close', () => {
    watcher = undefined;
    window.history.back();
  });
}

function stopWatching() {
  if (!watcher || !(navigator.userActivation?.hasBeenActive || stack.depth() === 0)) return;
  watcher.destroy();
  watcher = undefined;
}

for (const type of ['pointerup', 'keyup']) window.addEventListener(type, stopWatching, true);

/** While `open`, the Back button of the device calls `close` instead of leaving the app. */
export function useBackLayer(open: boolean, close: () => void) {
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });
  useEffect(() => {
    if (!open) return;
    return stack.open({ close: () => closeRef.current() });
  }, [open]);
}
