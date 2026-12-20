import { formatSpanishDate } from './dates';
import { CREW_ROLES, type ServicePlan, type Song } from '../types';

export function buildWhatsAppSetlistMessage(
  service: ServicePlan,
  songs: Song[],
  groupName = 'Alabanza Domingos'
): string {
  const songMap = new Map(songs.map((s) => [s.id, s]));
  const dateLabel = formatSpanishDate(service.date);
  const capitalizedDate = dateLabel.charAt(0).toUpperCase() + dateLabel.slice(1);
  const appUrl = typeof window !== 'undefined' ? window.location.origin : 'https://ipc-setlists-iglesia.netlify.app';

  const timeLabel = service.time ? ` · ${service.time} hs` : '';
  const typePrefix = service.type === 'event' ? '✨ *Evento Especial*' : '🎵 *Iglesia Puerta del Cielo*';

  const lines: string[] = [
    typePrefix,
    `📌 *${service.title}*`,
    `📅 *${capitalizedDate}${timeLabel}*`,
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

  lines.push('', `🎶 *Canciones del domingo (${service.items.length}):*`);

  if (service.items.length === 0) {
    lines.push('_(Aún sin canciones asignadas)_');
  } else {
    service.items.forEach((item, idx) => {
      const song = songMap.get(item.songId);
      if (!song) return;
      const tempoLabel = song.tempo === 'rapida' ? 'Rápida' : 'Lenta';
      const noteText = item.notes?.trim() ? ` — _${item.notes.trim()}_` : '';
      lines.push(`${idx + 1}. *${song.title}* (${song.artist}) · Tono *${item.key}* · ${tempoLabel}${noteText}`);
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
