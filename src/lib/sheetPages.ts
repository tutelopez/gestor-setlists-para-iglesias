import type { ServicePlan, Song } from '../types.ts';
import { addDaysISO } from './dates.ts';

/** The original paper of a song: photos, or the pages of a PDF turned into pictures. */
export const MAX_SHEET_PAGES = 10;

/** Long side of a page: enough to read small handwriting after zooming in. */
export const PAGE_SIDE = 1600;

/** Firestore takes documents of up to 1 MiB; see isValidSheetPage in firestore.rules. */
export const MAX_PAGE_BYTES = 700_000;

/** A page ready to be saved. */
export interface NewSheetPage {
  id: string;
  /** JPEG */
  image: Uint8Array;
}

/** The size that fits in a square without changing the proportions, and never grows. */
export function fitWithin(width: number, height: number, side: number) {
  const scale = Math.min(1, side / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export const isPdf = (file: { name: string; type: string }) =>
  file.type === 'application/pdf' || /\.pdf$/i.test(file.name);

const DAYS_KEPT = 10;

/** Pages of the songs about to be played: they are downloaded ahead, to have them offline. */
export function pagesForComingServices(
  services: ServicePlan[],
  songs: Song[],
  groupIds: string[],
  today: string
): string[] {
  const last = addDaysISO(today, DAYS_KEPT);
  const played = new Set(
    services
      .filter(
        (s) =>
          groupIds.includes(s.groupId) &&
          !s.finishedAt &&
          s.date <= last &&
          (s.endDate || s.date) >= today
      )
      .flatMap((s) => s.items.map((item) => item.songId))
  );
  return [...new Set(songs.flatMap((s) => (played.has(s.id) && s.sheetPages) || []))];
}
