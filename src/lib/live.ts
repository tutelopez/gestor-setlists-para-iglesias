import { MULTIMEDIA_ROLE, type LiveGuide, type LiveSession, type UserProfile } from '../types.ts';
import type { ParsedLine } from './chords.ts';
import { parseRoles } from './roles.ts';

/**
 * A live session with no song or key change for this long was left on by mistake
 * (e.g. the leader closed the app after the service without stopping it).
 */
export const LIVE_SESSION_MAX_IDLE_MS = 4 * 60 * 60 * 1000;

/** Milliseconds until the session expires; 0 when it is stopped or already expired. */
export function liveSessionRemainingMs(session: LiveSession | null, now: number): number {
  if (!session?.active) return 0;
  const updatedAt = Date.parse(session.updatedAt);
  if (Number.isNaN(updatedAt)) return 0;
  return Math.max(0, updatedAt + LIVE_SESSION_MAX_IDLE_MS - now);
}

export const LIVE_GUIDES: LiveGuide[] = ['leader', 'media'];

export type LiveSessions = Record<LiveGuide, LiveSession | null>;

/** The leader and the multimedia team can be live at once, each in a document of their own. */
export function liveSessionId(groupId: string, guide: LiveGuide): string {
  return guide === 'media' ? `${groupId}_media` : groupId;
}

/** What someone can direct as. A leader who also does multimedia chooses each time. */
export function guidesOf(user: Pick<UserProfile, 'role' | 'instrument'> | null): LiveGuide[] {
  if (!user) return [];
  const guides: LiveGuide[] = [];
  if (user.role === 'admin' || user.role === 'superadmin') guides.push('leader');
  if (parseRoles(user.instrument).includes(MULTIMEDIA_ROLE)) guides.push('media');
  return guides;
}

const DEVICE_KEY = 'ipc_live_device_v1';
let device = '';

/** The person who directs may have the app open in two devices, and only one of them directs. */
export function thisDevice(): string {
  if (device) return device;
  try {
    device = localStorage.getItem(DEVICE_KEY) || '';
  } catch {
    // It will be another one the next time the app opens
  }
  if (!device) {
    device = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    try {
      localStorage.setItem(DEVICE_KEY, device);
    } catch {
      // As above
    }
  }
  return device;
}

/** True in the device that directs. Sessions from before devices were saved count for any. */
export function isDirecting(
  session: LiveSession | null,
  uid: string | undefined,
  ownDevice = thisDevice()
): boolean {
  return Boolean(
    session?.active &&
      session.leaderUid === uid &&
      (!session.device || session.device === ownDevice)
  );
}

/** The key is the leader's decision: following multimedia in the same song, it is still theirs. */
export function keyToFollow(sessions: LiveSessions, guide: LiveGuide): string | undefined {
  const { leader } = sessions;
  const followed = sessions[guide];
  return leader?.active && leader.songId === followed?.songId ? leader.songKey : followed?.songKey;
}

/** A place in the lyrics that means the same in every device, whatever its letter size. */
export interface LivePlace {
  /** Line of the song as it is saved, or -1 for the top of the sheet. */
  line: number;
  /** Which time it appears, because the order of a service can repeat a part. */
  nth: number;
}

export const TOP: LivePlace = { line: -1, nth: 0 };

/** Personal notes and the titles that an order adds are not lines of the song. */
const isSongLine = (line: ParsedLine) => line.source >= 0 && !line.personal;

export function placeOf(lines: ParsedLine[], index: number): LivePlace {
  if (index < 0) return TOP;
  let at = index;
  while (at < lines.length && !isSongLine(lines[at])) at++;
  if (at === lines.length) {
    at = index;
    while (at >= 0 && !isSongLine(lines[at])) at--;
  }
  if (at < 0) return TOP;
  const { source } = lines[at];
  const nth = lines.slice(0, at).filter((l) => isSongLine(l) && l.source === source).length;
  return { line: source, nth };
}

/** Where that place is in this device's sheet: -1 for the top, null if it doesn't have it. */
export function indexOfPlace(lines: ParsedLine[], place: LivePlace): number | null {
  if (place.line < 0) return -1;
  let found: number | null = null;
  let seen = 0;
  for (let i = 0; i < lines.length; i++) {
    if (!isSongLine(lines[i]) || lines[i].source !== place.line) continue;
    found = i;
    if (seen === place.nth) break;
    seen++;
  }
  return found;
}

export interface LiveSection {
  /** Its title in the sheet, or -1 for what comes before the first title. */
  index: number;
  label: string;
}

/** The parts to jump to, in the order they are on screen. */
export function liveSections(lines: ParsedLine[]): LiveSection[] {
  const sections = lines.flatMap((line, index) =>
    line.type === 'section'
      ? [{ index, label: line.text.replace(/[[\]:]/g, '').trim() || 'Parte' }]
      : []
  );
  if (!sections.length) return [];
  const opening = lines.slice(0, sections[0].index).some((line) => line.type !== 'blank');
  return opening ? [{ index: -1, label: 'Inicio' }, ...sections] : sections;
}

/** Position in `sections` of the one that has this line, or -1. */
export function sectionAt(sections: LiveSection[], index: number): number {
  let found = sections.length ? 0 : -1;
  sections.forEach((section, i) => {
    if (section.index <= index) found = i;
  });
  return found;
}
