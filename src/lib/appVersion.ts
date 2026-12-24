import { useEffect, useState } from 'react';

/** The build puts a different file name in the page for each version. */
export function pageScript(html: string): string | null {
  return html.match(/\/assets\/index-[\w-]+\.js/)?.[0] ?? null;
}

const openScript = () => pageScript(document.documentElement.outerHTML);

async function hasNewVersion(): Promise<boolean> {
  // no-store: the service worker lets it through, so it is never answered with a saved page
  const res = await fetch('/', { cache: 'no-store' });
  const published = res.ok ? pageScript(await res.text()) : null;
  const open = openScript();
  return Boolean(published && open && published !== open);
}

/** Whether a newer version than the open one is published: it looks each time the app is shown. */
export function useNewVersion(): boolean {
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    if (available) return;
    let mounted = true;
    const check = () => {
      if (document.visibilityState !== 'visible') return;
      hasNewVersion()
        .then((found) => mounted && found && setAvailable(true))
        .catch(() => {
          // Without connection it looks again next time
        });
    };
    check();
    document.addEventListener('visibilitychange', check);
    return () => {
      mounted = false;
      document.removeEventListener('visibilitychange', check);
    };
  }, [available]);

  return available;
}
