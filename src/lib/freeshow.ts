import type { ServicePlan, Song } from '../types.ts';
import { parseAndTransposeLyrics, type ParsedLine } from './chords.ts';
import { splitSongParts } from './songOrder.ts';

/**
 * A setlist as a FreeShow project (https://freeshow.app), the free program that projects lyrics.
 * FreeShow has no published format: this is what its own "import project" reads, checked with
 * the code of version 1.6.9-beta.1. The ids come from the app, so importing a setlist again updates it instead of
 * adding every song twice.
 */

/** More lines than this don't read well from the back of the room. */
const MAX_LINES = 4;

/** Text box of FreeShow's own imports, on a 1920x1080 slide. */
const BOX = 'top:88px;left:50px;height:904px;width:1820px;';

/** FreeShow gives each of these its color, its name in the user's language and its number. */
const GROUPS: [RegExp, string][] = [
  [/^intro/, 'intro'],
  [/^(verso|estrofa|verse)/, 'verse'],
  [/^pre[\s-]?(coro|chorus)/, 'pre_chorus'],
  [/^(coro|estribillo|chorus)/, 'chorus'],
  [/^(puente|bridge)/, 'bridge'],
  [/^(interludio|instrumental)/, 'break'],
  [/^(final|outro|cierre)/, 'outro'],
  [/^(tag|coda)/, 'tag'],
];

/** Written for the band, not to be sung: "(x2)", "bis", "[Coro] x2". */
const BAND_MARK_RE = /^(\[[^\]]*\]\s*)?\(?\s*(x\s*\d+|\d+\s*x|bis)?\s*\)?$/i;

/** The marks that the scanned songbook left at the end of some titles. */
const TITLE_MARK_RE = /\s*\((incompleto|revisar|incompleto, revisar)\)\s*$/i;

interface FreeShowSlide {
  group: string | null;
  color: string | null;
  globalGroup?: string;
  settings: object;
  notes: string;
  items: { style: string; lines: { align: string; text: { value: string; style: string }[] }[] }[];
  children?: string[];
}

interface FreeShowLayout {
  name: string;
  notes: string;
  slides: { id: string }[];
}

interface FreeShowShow {
  name: string;
  category: string;
  settings: { activeLayout: string; template: string };
  timestamps: { created: number; modified: number; used: null };
  meta: { title: string; artist?: string; key: string };
  slides: Record<string, FreeShowSlide>;
  layouts: Record<string, FreeShowLayout>;
  media: object;
}

export interface FreeShowProject {
  project: {
    id: string;
    name: string;
    created: number;
    modified: number;
    parent: string;
    shows: { id: string; type: 'show'; layout: string }[];
  };
  categories: Record<string, { name: string; icon: string }>;
  shows: Record<string, FreeShowShow>;
}

const safeId = (id: string) => `ipc-${id.replace(/[^\w-]/g, '-')}`;

const songTitle = (song: Song) => song.title.replace(TITLE_MARK_RE, '').trim();

/** The sung lines of a part, in the stanzas that its blank lines make. */
function stanzasOf(lines: ParsedLine[]): string[][] {
  const stanzas: string[][] = [[]];
  for (const line of lines) {
    if (line.type === 'blank') {
      stanzas.push([]);
    } else if (line.type === 'lyric' && !BAND_MARK_RE.test(line.text.trim())) {
      // Lyrics have extra spaces to leave room for the chords
      stanzas[stanzas.length - 1].push(line.text.trim().replace(/\s+/g, ' '));
    }
  }
  const sung = stanzas.filter((stanza) => stanza.length > 0);
  // With a blank line after every line, they don't separate anything
  return sung.every((stanza) => stanza.length === 1) && sung.length > 1 ? [sung.flat()] : sung;
}

/** Slides of a similar length: six lines are 3 and 3, not 4 and 2. */
function slidesOf(stanza: string[]): string[][] {
  const count = Math.ceil(stanza.length / MAX_LINES);
  return Array.from({ length: count }, (_, i) =>
    stanza.slice(
      Math.ceil((i * stanza.length) / count),
      Math.ceil(((i + 1) * stanza.length) / count)
    )
  );
}

function slide(group: string | null, lines: string[]): FreeShowSlide {
  const globalGroup = group && GROUPS.find(([re]) => re.test(group.toLowerCase()))?.[1];
  return {
    group: globalGroup || group,
    color: null,
    ...(globalGroup ? { globalGroup } : {}),
    settings: {},
    notes: '',
    items: [
      { style: BOX, lines: lines.map((value) => ({ align: '', text: [{ value, style: '' }] })) },
    ],
  };
}

/** The slides of a song, and which ones belong to each of its parts. */
function songSlides(song: Song) {
  const { parts, written } = splitSongParts(parseAndTransposeLyrics(song.lyricsChords, 0));
  const slides: Record<string, FreeShowSlide> = {};
  const byPart = new Map<string, string[]>();
  const add = (value: FreeShowSlide) => {
    const id = `slide-${Object.keys(slides).length + 1}`;
    slides[id] = value;
    return id;
  };
  for (const part of parts) {
    const stanzas = stanzasOf(part.lines);
    const untitled = !part.lines.some((line) => line.type === 'section');
    // Without titles, each stanza is a verse. With them, the whole part is one group
    const groups = untitled ? stanzas.map((stanza) => [stanza]) : [stanzas];
    const ids = groups.flatMap((group) => {
      const [first, ...rest] = group.flatMap(slidesOf);
      if (!first) return [];
      const id = add(slide(untitled ? 'Verso' : part.id, first));
      if (rest.length > 0) slides[id].children = rest.map((lines) => add(slide(null, lines)));
      return [id];
    });
    byPart.set(part.id, ids);
  }
  return { slides, byPart, written };
}

/** The songs of a service in playing order, each with its parts in the order of that service. */
export function buildFreeShowProject(
  service: Pick<ServicePlan, 'id' | 'title' | 'date' | 'items'>,
  songs: Song[],
  now = Date.now()
): { file: FreeShowProject; withoutLyrics: string[] } {
  const shows: FreeShowProject['shows'] = {};
  const refs: FreeShowProject['project']['shows'] = [];
  const withoutLyrics = new Set<string>();

  for (const item of service.items) {
    const song = songs.find((s) => s.id === item.songId);
    if (!song) continue;
    const id = safeId(song.id);
    const { slides, byPart, written } = songSlides(song);
    const order = (item.order?.length ? item.order : written).flatMap((p) => byPart.get(p) || []);
    if (order.length === 0) withoutLyrics.add(songTitle(song));

    const show = (shows[id] ??= {
      name: songTitle(song),
      category: 'song',
      settings: { activeLayout: 'layout-1', template: 'default' },
      timestamps: { created: now, modified: now, used: null },
      meta: {
        title: songTitle(song),
        ...(song.artist && song.artist !== 'Desconocido' ? { artist: song.artist } : {}),
        key: item.key,
      },
      slides,
      layouts: {},
      media: {},
    });
    // A song sung twice in a service can have another order the second time
    const layoutSlides = order.map((slideId) => ({ id: slideId }));
    const same = Object.entries(show.layouts).find(
      ([, layout]) => JSON.stringify(layout.slides) === JSON.stringify(layoutSlides)
    );
    const number = Object.keys(show.layouts).length + 1;
    const layout = same?.[0] ?? `layout-${number}`;
    show.layouts[layout] ??= { name: `Orden ${number}`, notes: '', slides: layoutSlides };
    refs.push({ id, type: 'show', layout });
  }

  return {
    file: {
      project: {
        id: safeId(service.id),
        name: `${service.date} ${service.title}`.trim(),
        created: now,
        modified: now,
        parent: '/',
        shows: refs,
      },
      categories: { song: { name: 'category.song', icon: 'song' } },
      shows,
    },
    withoutLyrics: [...withoutLyrics],
  };
}

/** FreeShow finds the setlist in Downloads by this extension. */
export function freeShowFileName(service: Pick<ServicePlan, 'title' | 'date'>): string {
  const title = service.title.replace(/[\\/:*?"<>|]/g, '').trim();
  return `${`${service.date} ${title}`.trim()}.project`;
}
