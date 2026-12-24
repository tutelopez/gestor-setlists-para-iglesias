import { formatSpanishDate } from './dates.ts';
import { CREW_ROLES, type RehearsalSong, type ServicePlan, type Song } from '../types.ts';
import { normalizeText, splitPeople } from './vocals.ts';

const SERVICE_PARAM = 'servicio';

function appOrigin(): string {
  return typeof window !== 'undefined'
    ? window.location.origin
    : 'https://ipc-ministerio-alabanza.web.app';
}

/** Link that opens the app on one service, so its people can confirm. */
export function serviceUrl(serviceId: string): string {
  return `${appOrigin()}/?${SERVICE_PARAM}=${encodeURIComponent(serviceId)}`;
}

/** Where a notice takes whoever taps it. */
export function noticeUrl(serviceId?: string): string {
  return serviceId ? serviceUrl(serviceId) : `${appOrigin()}/`;
}

/** Service id carried by a link made with `serviceUrl`, e.g. from `window.location.search`. */
export function serviceIdFromUrl(search: string): string | null {
  return new URLSearchParams(search).get(SERVICE_PARAM);
}

function serviceWhen(service: Pick<ServicePlan, 'date' | 'time'>): string {
  const label = formatSpanishDate(service.date);
  const time = service.time ? ` · ${service.time} hs` : '';
  return `${label.charAt(0).toUpperCase()}${label.slice(1)}${time}`;
}

export interface PendingPerson {
  name: string;
  roles: string[];
}

/** People assigned to a service who have not said yes or no yet, each one listed once. */
export function pendingCrew(
  service: Pick<ServicePlan, 'crew' | 'crewConfirmations'>
): PendingPerson[] {
  const byName = new Map<string, PendingPerson>();
  for (const role of CREW_ROLES) {
    if ((service.crewConfirmations?.[role] || 'pending') !== 'pending') continue;
    for (const name of splitPeople(service.crew?.[role] || '')) {
      const id = normalizeText(name);
      const person = byName.get(id) || { name, roles: [] };
      person.roles.push(role);
      byName.set(id, person);
    }
  }
  return Array.from(byName.values());
}

export function buildWhatsAppPendingMessage(
  service: ServicePlan,
  groupName = 'Alabanza Domingos'
): string {
  const people = pendingCrew(service);
  return [
    `⏳ *Faltan confirmar (${people.length})*`,
    `📌 *${service.title}*`,
    `📅 *${serviceWhen(service)}*`,
    `🙌 Grupo: _${groupName}_`,
    '',
    ...people.map((p) => `• *${p.name}* · ${p.roles.join(', ')}`),
    '',
    '👉 *Entra y toca Sí, voy o No puedo:*',
    serviceUrl(service.id),
  ].join('\n');
}

export function buildWhatsAppConfirmMessage(
  service: ServicePlan,
  groupName = 'Alabanza Domingos'
): string {
  return [
    `✅ *Confirma tu asistencia*`,
    `📌 *${service.title}*`,
    `📅 *${serviceWhen(service)}*`,
    `🙌 Grupo: _${groupName}_`,
    '',
    '👉 *Entra y toca Sí, voy o No puedo:*',
    serviceUrl(service.id),
  ].join('\n');
}

export function buildWhatsAppRehearsalMessage(
  rehearsalDate: string,
  rehearsalTime: string,
  studySongs: RehearsalSong[],
  groupName = 'Alabanza Domingos',
  notes?: string
): string {
  const dateLabel = formatSpanishDate(rehearsalDate);
  const capDate = dateLabel.charAt(0).toUpperCase() + dateLabel.slice(1);
  const appUrl = appOrigin();

  const newSongs = studySongs.filter((s) => s.kind === 'new_song' && s.status === 'studying');
  const repSongs = studySongs.filter(
    (s) => s.kind === 'repertoire_practice' && s.status === 'studying'
  );

  const lines: string[] = [
    `🎸 *Recordatorio de Ensayo · Iglesia Puerta del Cielo*`,
    `📅 *${capDate} · ${rehearsalTime} hs*`,
    `🙌 Grupo: _${groupName}_`,
    `⚠️ _¡Importante no faltar y llegar puntuales!_`,
  ];

  if (notes?.trim()) {
    lines.push(`📝 _${notes.trim()}_`);
  }

  if (newSongs.length > 0) {
    lines.push(
      '',
      `📚 *Canciones NUEVAS para estudiar en casa y traer aprendidas (${newSongs.length}):*`
    );
    newSongs.forEach((s, idx) => {
      lines.push(
        `${idx + 1}. *${s.title}* (${s.artist}) · Tono *${s.suggestedKey}*${
          s.postponedCount > 0 ? ' _(repaso pendiente)_' : ''
        }`
      );
    });
  }

  if (repSongs.length > 0) {
    lines.push('', `🎶 *Del repertorio para repasar en el ensayo (${repSongs.length}):*`);
    repSongs.forEach((s, idx) => {
      lines.push(`${idx + 1}. *${s.title}* · Tono *${s.suggestedKey}*`);
    });
  }

  lines.push('', `🔗 *Estudiar acordes y letras en la app:*`, appUrl);
  return lines.join('\n');
}

export function buildWhatsAppSetlistMessage(
  service: ServicePlan,
  songs: Song[],
  groupName = 'Alabanza Domingos'
): string {
  const songMap = new Map(songs.map((s) => [s.id, s]));
  const appUrl = appOrigin();
  const typePrefix = service.type === 'event' ? '✨ *Evento Especial*' : '🎵 *Iglesia Puerta del Cielo*';

  const lines: string[] = [
    typePrefix,
    `📌 *${service.title}*`,
    `📅 *${serviceWhen(service)}*`,
    `🙌 Grupo: _${groupName}_`,
  ];

  if (service.notes?.trim()) {
    lines.push(`📝 _${service.notes.trim()}_`);
  }

  // Only include assigned crew roles (skip empty or "—")
  const assignedCrew = CREW_ROLES.map((role) => {
    const person = service.crew?.[role]?.trim();
    return person && person !== '—' ? `• ${role}: *${person}*` : null;
  }).filter(Boolean) as string[];

  if (assignedCrew.length > 0) {
    lines.push('', '🎹 *Servidores:*', ...assignedCrew);
  }

  lines.push('', `🎶 *Canciones (${service.items.length}):*`);

  if (service.items.length === 0) {
    lines.push('_(Aún sin canciones asignadas)_');
  } else {
    service.items.forEach((item, idx) => {
      const song = songMap.get(item.songId);
      if (!song) return;
      const tempoLabel = song.tempo === 'rapida' ? 'Rápida' : 'Lenta';
      const leadText = item.leadVocal ? ` · 🎤 *${item.leadVocal}*` : '';
      const noteText = item.notes?.trim() ? ` — _${item.notes.trim()}_` : '';
      lines.push(`${idx + 1}. *${song.title}* (${song.artist}) · Tono *${item.key}*${leadText} · ${tempoLabel}${noteText}`);
    });
  }

  lines.push('', `🔗 *Ver acordes y cambiar tonalidad:*`, appUrl);

  return lines.join('\n');
}

export function openWhatsAppWithMessage(message: string) {
  const url = `https://wa.me/?text=${encodeURIComponent(message)}`;
  window.open(url, '_blank', 'noopener,noreferrer');
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
