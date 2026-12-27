import type { ServicePlan, ServiceSongItem, Song, SongVocalist } from '../types';

export const MAX_VOCALISTS = 20;
export const MAX_TAGS = 12;

/** Crew roles that sing, in the order they appear in a service. */
export const VOICE_ROLES = ['Voz principal', 'Voz de apoyo', 'Segunda voz de apoyo'] as const;

/** Lowercase, accent-free text, so "Adoración" and "adoracion" compare as equal. */
export function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

/** Trims, drops empty names and keeps the first entry of each repeated one. */
export function uniqueNames(names: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of names) {
    const name = raw.trim().replace(/\s+/g, ' ');
    const id = normalizeText(name);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(name);
  }
  return out;
}

/** Adds the themes typed in a text, separated by commas, to the ones a song has. */
export function joinTags(tags: string[], text: string): string[] {
  return uniqueNames([...tags, ...text.split(',')]).slice(0, MAX_TAGS);
}

export function cleanVocalists(vocalists: SongVocalist[]): SongVocalist[] {
  return uniqueNames(vocalists.map((v) => v.name))
    .slice(0, MAX_VOCALISTS)
    .map((name) => {
      const source = vocalists.find((v) => normalizeText(v.name) === normalizeText(name))!;
      return { name, key: source.key };
    });
}

export function findVocalist(
  song: Pick<Song, 'vocalists'> | undefined,
  name: string | undefined
): SongVocalist | undefined {
  if (!name) return undefined;
  const id = normalizeText(name);
  return song?.vocalists?.find((v) => normalizeText(v.name) === id);
}

/** Splits a crew field such as "Juli y Fede" or "Juli, Fede" into single names. */
export function splitPeople(text: string): string[] {
  return uniqueNames(text.split(/\s*[,;/+&]\s*|\s+[ye]\s+/i)).filter((name) => name !== '—');
}

/**
 * The singer of a song that a crew name refers to. The crew may have the full name of the
 * account and the song a short one ("Juli"), but two different surnames are two people.
 */
function findSingerNamed(song: Song, name: string): SongVocalist | undefined {
  const exact = findVocalist(song, name);
  if (exact) return exact;
  const surname = (text: string) => normalizeText(text).split(' ').slice(1).join(' ');
  const singers = (song.vocalists || []).map((v) => ({ ...v, uid: v.name, displayName: v.name }));
  const found = matchUsersByName(name, singers).filter(
    (v) => !surname(v.name) || !surname(name) || surname(v.name) === surname(name)
  );
  return found.length === 1 ? findVocalist(song, found[0].name) : undefined;
}

/**
 * Setlist entry for a song being added to a service: whoever is the lead voice that day
 * if they sing this song, otherwise the song's usual lead, each in their own key.
 */
export function buildServiceItem(song: Song, serviceLead?: string): ServiceSongItem {
  const ofTheDay = splitPeople(serviceLead || '')
    .map((name) => findSingerNamed(song, name))
    .find(Boolean);
  const vocalist = ofTheDay || song.vocalists?.[0];
  return vocalist
    ? { songId: song.id, key: vocalist.key, leadVocal: vocalist.name }
    : { songId: song.id, key: song.originalKey };
}

/** Changes who sings an entry, moving it to that person's key when the song has one. */
export function withLeadVocal(
  item: ServiceSongItem,
  song: Song | undefined,
  name: string
): ServiceSongItem {
  const { leadVocal: _previous, ...rest } = item;
  if (!name) return rest;
  return { ...rest, leadVocal: name, key: findVocalist(song, name)?.key || item.key };
}

export interface MatchableUser {
  uid: string;
  displayName: string;
}

/**
 * Accounts that a typed name refers to. Tries the full name, then the first name, then
 * short forms ("Juli" for "Julieta"). A typed surname narrows down people who share a name.
 */
export function matchUsersByName<T extends MatchableUser>(name: string, users: T[]): T[] {
  const wanted = normalizeText(name);
  if (!wanted) return [];
  const [first, ...surname] = wanted.split(' ');
  const people = users.map((user) => {
    const full = normalizeText(user.displayName);
    return { user, full, first: full.split(' ')[0] };
  });

  let found = people.filter((p) => p.full === wanted);
  if (!found.length) found = people.filter((p) => p.first === first);
  if (!found.length) {
    found = people.filter(
      (p) =>
        Math.min(p.first.length, first.length) >= 3 &&
        (p.first.startsWith(first) || first.startsWith(p.first))
    );
  }
  if (found.length > 1 && surname.length) {
    const narrowed = found.filter((p) => p.full.endsWith(surname.join(' ')));
    if (narrowed.length) found = narrowed;
  }
  return found.map((p) => p.user);
}

export interface WarmupUser extends MatchableUser {
  instrument?: string;
}

/**
 * Who gets the warm-up reminder: the service's voices plus the lead of each song, without
 * those who said they can't make it. If the service names no singer at all, every member
 * registered as a voice gets it.
 */
export function warmupRecipients<T extends WarmupUser>(
  service: {
    crew: Record<string, string>;
    crewConfirmations?: Record<string, string>;
    leadVocals: string[];
  },
  groupUsers: T[]
): T[] {
  const declined = new Set<string>();
  const names: string[] = [...service.leadVocals.flatMap(splitPeople)];
  for (const role of VOICE_ROLES) {
    const people = splitPeople(service.crew[role] || '');
    names.push(...people);
    if (service.crewConfirmations?.[role] === 'declined') {
      for (const person of people) {
        for (const user of matchUsersByName(person, groupUsers)) declined.add(user.uid);
      }
    }
  }

  const matched = names.length
    ? names.flatMap((name) => matchUsersByName(name, groupUsers))
    : groupUsers.filter((u) => normalizeText(u.instrument || '').includes('voz'));
  return Array.from(new Map(matched.map((u) => [u.uid, u])).values()).filter(
    (u) => !declined.has(u.uid)
  );
}

export interface LeadToReplace {
  index: number; // Position in the setlist
  song: Song;
  leadVocal: string;
  options: SongVocalist[]; // Others who sing it, each with their key
}

/** Songs left without a lead because their singer said they can't make it. */
export function leadsToReplace(
  service: Pick<ServicePlan, 'items' | 'crew' | 'crewConfirmations'>,
  songs: Song[]
): LeadToReplace[] {
  const declined = VOICE_ROLES.filter(
    (role) => service.crewConfirmations?.[role] === 'declined'
  ).flatMap((role) => splitPeople(service.crew?.[role] || ''));
  if (!declined.length) return [];
  const cannot = (name: string) =>
    declined.some(
      (person) => matchUsersByName(person, [{ uid: name, displayName: name }]).length > 0
    );

  const result: LeadToReplace[] = [];
  service.items.forEach((item, index) => {
    const song = songs.find((s) => s.id === item.songId);
    if (!song || !item.leadVocal || !splitPeople(item.leadVocal).some(cannot)) return;
    result.push({
      index,
      song,
      leadVocal: item.leadVocal,
      options: (song.vocalists || []).filter((v) => !cannot(v.name)),
    });
  });
  return result;
}

/** What each account leads in a setlist, e.g. { uid: ["Te doy gloria (C)"] }. */
export function songsByLead(
  items: ServiceSongItem[],
  songs: Song[],
  groupUsers: MatchableUser[]
): Map<string, string[]> {
  const result = new Map<string, string[]>();
  for (const item of items) {
    const song = songs.find((s) => s.id === item.songId);
    if (!song || !item.leadVocal) continue;
    const uids = new Set(
      splitPeople(item.leadVocal).flatMap((name) =>
        matchUsersByName(name, groupUsers).map((u) => u.uid)
      )
    );
    for (const uid of uids) {
      result.set(uid, [...(result.get(uid) || []), `${song.title} (${item.key})`]);
    }
  }
  return result;
}
