import { useEffect, useRef } from 'react';
import { createBackStack } from './backStack';

const stack = createBackStack(window.history, (run) => window.setTimeout(run, 0));

/** Chrome closes dialogs with Back on its own; other browsers go back in the history instead. */
function closeTopDialog(): boolean {
  const dialog = Array.from(document.querySelectorAll<HTMLDialogElement>('dialog[open]')).pop();
  if (!dialog) return false;
  if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close();
  return true;
}

window.addEventListener('popstate', (e) => stack.onPop(e.state, closeTopDialog));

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
