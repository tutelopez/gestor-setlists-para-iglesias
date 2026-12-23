export interface ReferenceAudio {
  href: string;
  /** "YouTube", "Spotify"... when the site is a known one. */
  site?: string;
  /** Only a list of search results: nobody chose a version yet. */
  isSearch: boolean;
}

const SITES: [RegExp, string][] = [
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'YouTube'],
  [/(^|\.)(spotify\.com|spotify\.link)$/, 'Spotify'],
  [/(^|\.)music\.apple\.com$/, 'Apple Music'],
  [/(^|\.)drive\.google\.com$/, 'Google Drive'],
  [/(^|\.)soundcloud\.com$/, 'SoundCloud'],
];

export function parseReferenceAudio(link?: string): ReferenceAudio | null {
  let url: URL;
  try {
    url = new URL(link?.trim() || '');
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const host = url.hostname.toLowerCase();
  return {
    href: url.href,
    site: SITES.find(([re]) => re.test(host))?.[1],
    isSearch: /(^|\.)youtube\.com$/.test(host) && url.pathname === '/results',
  };
}

/** Whether it leads to one version, and not to a search. */
export function hasVersion(audio: ReferenceAudio | null): audio is ReferenceAudio {
  return Boolean(audio && !audio.isSearch);
}

/** What tapping the link does. */
export function audioLabel({ site, isSearch }: ReferenceAudio): string {
  if (isSearch) return 'Buscar en YouTube';
  return site ? `Escuchar en ${site}` : 'Escuchar el audio de referencia';
}

/** The link inside a pasted text: phones share "Escucha esta canción https://..." */
export function extractLink(text: string): string | null {
  const found = text.match(/https?:\/\/\S+/i)?.[0];
  if (found) return parseReferenceAudio(found)?.href ?? null;
  const bare = text.trim();
  return /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(bare)
    ? (parseReferenceAudio(`https://${bare}`)?.href ?? null)
    : null;
}
