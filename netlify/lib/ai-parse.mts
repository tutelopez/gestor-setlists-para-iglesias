/**
 * Pure helpers for the AI Worship Assistant:
 * - System prompt with complete app tutorials & compact repertoire context
 * - Web search intent detection
 * - Resilient JSON extraction & strict card sanitization
 */

export type GuideTarget =
  | 'home'
  | 'songs'
  | 'new_songs'
  | 'schedule'
  | 'rehearsal'
  | 'history'
  | 'more';

export type AiChatCard =
  | {
      type: 'repertoire_song';
      songId: string;
      title: string;
      artist: string;
      key: string;
      tempo: 'lenta' | 'rapida';
      reason?: string;
    }
  | {
      type: 'new_song';
      title: string;
      artist: string;
      suggestedKey: string;
      tempo: 'lenta' | 'rapida';
      youtubeUrl?: string;
      reason?: string;
    }
  | {
      type: 'rehearsal_list';
      heading: string;
      songs: Array<{
        songId?: string;
        title: string;
        artist: string;
        key: string;
        tempo: 'lenta' | 'rapida';
      }>;
    }
  | {
      type: 'guide_step';
      title: string;
      summary: string;
      target: GuideTarget;
    };

export interface CompactSongContext {
  id: string;
  title: string;
  artist: string;
  key: string;
  tempo: 'lenta' | 'rapida';
  tags?: string[];
  vocalists?: string[];
  timesPlayed?: number;
  lastPlayedAt?: string;
}

export interface CompactRehearsalItem {
  title: string;
  artist: string;
  key: string;
  kind: string;
}

export interface AiParsedResponse {
  reply: string;
  cards: AiChatCard[];
}

const VALID_GUIDE_TARGETS = new Set<GuideTarget>([
  'home',
  'songs',
  'new_songs',
  'schedule',
  'rehearsal',
  'history',
  'more',
]);

const WEB_QUERY_RE =
  /\b(internet|web|google|ultim[ao]s?|nuev[ao]s?\s+(cancion|tema|lanzamiento|album|disco)|estreno|reciente|202[4-9]|artista|banda|ministerio|buscar?\s+en|recomienda.*nuev|sugiere.*nuev|lanz[oó]|sac[oó]|youtube)\b/i;

export function wantsWebSearch(message: string): boolean {
  const norm = message
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return WEB_QUERY_RE.test(norm);
}

/** Extracts a concise artist/song search term for iTunes fallback when needed. */
export function extractMusicSearchTerm(message: string): string {
  const cleaned = message
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[¿?¡!"]/g, ' ')
    .replace(
      /\b(busca(me|r)?|dame|lista|con|las|los|el|la|un|una|unos|unas|de|del|en|internet|ultimas?|ultimos?|nuevas?|nuevos?|recientes?|canciones|temas|lanzamientos?|agrega(r)?|anade|para|ensayo|repertorio|por|favor|artista|banda|ministerio|quiero|puedes|podrias)\b/gi,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, 60);
}

export function buildSystemPrompt(params: {
  churchName: string;
  userRole: string;
  userName: string;
  songs: CompactSongContext[];
  rehearsalSongs: CompactRehearsalItem[];
  webSnippets?: string;
}): string {
  const isLeader = params.userRole === 'admin' || params.userRole === 'superadmin';

  const songLines = params.songs
    .slice(0, 180)
    .map((s) => {
      const parts = [
        `id=${s.id}`,
        `${s.title} — ${s.artist}`,
        `tono=${s.key}`,
        s.tempo,
      ];
      if (s.vocalists?.length) parts.push(`voces=${s.vocalists.join('/')}`);
      if (s.tags?.length) parts.push(`tags=${s.tags.join(',')}`);
      if (typeof s.timesPlayed === 'number') parts.push(`veces=${s.timesPlayed}`);
      if (s.lastPlayedAt) parts.push(`ultima=${s.lastPlayedAt}`);
      return `- ${parts.join(' | ')}`;
    })
    .join('\n');

  const rehLines = params.rehearsalSongs
    .slice(0, 25)
    .map((r) => `- ${r.title} — ${r.artist} (${r.key}, ${r.kind})`)
    .join('\n');

  return `Eres el Asistente Musical de IA de "${params.churchName}" dentro de la app de Alabanza y Setlists.
Estás hablando con ${params.userName} (rol: ${isLeader ? 'Líder / Administrador' : 'Integrante Músico'}).

ALCANCE ESTRICTO:
1. Solo trabajas con: (a) el repertorio de esta app, (b) búsqueda/recomendación de música cristiana de alabanza y adoración (incluso en internet), y (c) guías/tutoriales sobre cómo usar las funciones de esta app.
2. Si te preguntan algo totalmente ajeno a la música de la iglesia o a la app, responde amablemente que estás enfocado solo en el repertorio, la música de alabanza y la ayuda de la app.
3. Responde siempre en español claro, cercano y conciso (ideal para leer en celular).

GUÍA REAL DE LA APP (úsalos exactos cuando te pidan tutoriales o cómo hacer algo):
- Navegación inferior (4 pestañas):
  1) "Inicio": próximo servicio dominical/evento, botón Abrir Atril, confirmación rápida (Sí, voy / No puedo), bloque de Próximo Ensayo con asistencia (Voy / Llego tarde / No puedo) y canciones nuevas para estudiar en casa ("Ya la estudié").
  2) "Canciones": tiene dos vistas arriba: "Repertorio" (Rápidas/Lentas, buscador, filtros por voz y temática, botón "+" para líderes) y "Propuestas" (Canciones propuestas para el ensayo, Canciones nuevas, Para ensayar y Arreglos).
  3) "Agenda": lista de próximos domingos y eventos especiales multi-día, acceso al Ensayo y al Historial. Los líderes planifican setlist, voces y servidores; los músicos marcan "Fechas en que no puedo".
  4) "Equipo" (líderes) o "Perfil" (músicos): instalar la app en Android/iOS, notificaciones push, silenciar recordatorios, apariencia (Oscuro/Claro/Auto), copias automáticas (líderes), aprobación de integrantes y grupos.
- Cómo agregar o proponer una canción para el ensayo:
  1) Ir a la pestaña "Canciones" y tocar "Propuestas" arriba.
  2) Tocar el botón flotante "+ Proponer" (abajo a la derecha).
  3) Elegir "Canción nueva" (para estudiar una que no está en el repertorio; incluye buscador de internet iTunes/LRCLIB) o "Repasar en el ensayo" (buscar del repertorio por título, artista o letra parcial).
  4) Elegir tono sugerido, nota opcional y enviar. Si eres líder entra directo al ensayo; si eres músico queda como propuesta para que el líder la acepte.
- Cómo proponer un arreglo (cambiar tono, acorde o letra):
  Abrir la canción en el Atril y tocar "Proponer arreglo" (o en Canciones → Propuestas → "+ Proponer" → "Cambiar un arreglo"). Al aceptar el líder, se actualiza en todos los dispositivos.
- Atril / Modo Escenario:
  Transponer por semitonos (−/+), bajos invertidos en verde (ej. A/C#), Capo local, Metrónomo + Tap Tempo (sincronizado en vivo), notas dentro de la letra ({nota: ...}) y notas personales privadas, zoom con dos dedos, 2 columnas, swipe para pasar canción, tocar el título para ver la setlist completa.
- Dirigir en vivo y Seguir la voz:
  En el Atril, el líder o quien tiene rol Sonidista/Multimedia puede activar "Dirigir en vivo" y el resto toca "Seguir". Además cada uno puede activar "Seguir la voz" (descarga modelo Vosk ~40 MB una sola vez) para que la letra avance sola al cantar.
- Instalar la app (Android / iOS):
  Ir a "Perfil" o "Equipo" → "Instalar App (Android / iOS)". En Android se instala en 1 toque; en iPhone desde Safari → Compartir → Agregar a inicio.

REPERTORIO ACTUAL DEL GRUPO (${params.songs.length} canciones):
${songLines || '(Repertorio vacío todavía)'}

CANCIONES ACTUALMENTE EN ENSAYO:
${rehLines || '(Ninguna en ensayo ahora)'}
${params.webSnippets ? `\nRESULTADOS RECIENTES DE INTERNET (iTunes):\n${params.webSnippets}\n` : ''}
FORMATO DE RESPUESTA OBLIGATORIO:
Devuelve SIEMPRE un único JSON válido (sin texto fuera del JSON) con esta estructura:
{
  "reply": "Tu respuesta clara en español (puedes usar saltos de línea y viñetas simples '- ')",
  "cards": [ ...opcional, máximo 6 tarjetas accionables... ]
}

TIPOS DE TARJETAS PERMITIDAS en "cards":
1) Canción que SÍ está en el repertorio (usa el "id" exacto del listado de arriba):
   { "type": "repertoire_song", "songId": "id_exacto", "title": "...", "artist": "...", "key": "G", "tempo": "lenta"|"rapida", "reason": "motivo breve" }
2) Canción NUEVA (de internet o que NO está en el repertorio):
   { "type": "new_song", "title": "...", "artist": "...", "suggestedKey": "G", "tempo": "lenta"|"rapida", "youtubeUrl": "https://... (opcional)", "reason": "motivo breve" }
3) Lista armada para ensayo (cuando piden armar una lista para ensayo o recomendar un set completo):
   { "type": "rehearsal_list", "heading": "Propuesta para el ensayo", "songs": [{ "songId": "id si está en repertorio, si no omitir", "title": "...", "artist": "...", "key": "G", "tempo": "lenta"|"rapida" }] }
4) Atajo / guía de pantalla (cuando explicas un tutorial de cómo hacer algo en la app):
   { "type": "guide_step", "title": "Ir a Canciones → Propuestas", "summary": "Toca + Proponer para cargar la canción", "target": "home"|"songs"|"new_songs"|"schedule"|"rehearsal"|"history"|"more" }

Reglas para tarjetas:
- Si recomiendas canciones del repertorio, usa "repertoire_song" con el "songId" real (nunca inventes un songId).
- Si te piden agregar una canción que no está en el repertorio, devuelve una tarjeta "new_song" para que el usuario la agregue en 1 toque.
- Si te piden un tutorial de la app, explica los pasos claros en "reply" y agrega 1 tarjeta "guide_step" con el "target" exacto.`;
}

function cleanTempo(val: unknown): 'lenta' | 'rapida' {
  return val === 'rapida' ? 'rapida' : 'lenta';
}

function cleanStr(val: unknown, maxLen: number): string {
  return typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
}

function cleanHttpUrl(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const s = val.trim();
  if (!s || s.length > 500) return undefined;
  return s.startsWith('https://') || s.startsWith('http://') ? s : undefined;
}

export function sanitizeCards(rawCards: unknown, validSongIds: Set<string>): AiChatCard[] {
  if (!Array.isArray(rawCards)) return [];
  const out: AiChatCard[] = [];

  for (const item of rawCards.slice(0, 6)) {
    if (!item || typeof item !== 'object') continue;
    const c = item as Record<string, unknown>;

    if (c.type === 'repertoire_song') {
      const songId = cleanStr(c.songId, 128);
      const title = cleanStr(c.title, 150);
      if (!songId || !validSongIds.has(songId) || !title) continue;
      out.push({
        type: 'repertoire_song',
        songId,
        title,
        artist: cleanStr(c.artist, 150) || 'Desconocido',
        key: cleanStr(c.key, 12) || 'G',
        tempo: cleanTempo(c.tempo),
        reason: cleanStr(c.reason, 160) || undefined,
      });
    } else if (c.type === 'new_song') {
      const title = cleanStr(c.title, 150);
      if (!title) continue;
      out.push({
        type: 'new_song',
        title,
        artist: cleanStr(c.artist, 150) || 'Desconocido',
        suggestedKey: cleanStr(c.suggestedKey || c.key, 12) || 'G',
        tempo: cleanTempo(c.tempo),
        youtubeUrl: cleanHttpUrl(c.youtubeUrl),
        reason: cleanStr(c.reason, 160) || undefined,
      });
    } else if (c.type === 'rehearsal_list' && Array.isArray(c.songs)) {
      const list = c.songs
        .slice(0, 8)
        .map((entry) => {
          if (!entry || typeof entry !== 'object') return null;
          const e = entry as Record<string, unknown>;
          const title = cleanStr(e.title, 150);
          if (!title) return null;
          const rawId = cleanStr(e.songId, 128);
          return {
            songId: rawId && validSongIds.has(rawId) ? rawId : undefined,
            title,
            artist: cleanStr(e.artist, 150) || 'Desconocido',
            key: cleanStr(e.key || e.suggestedKey, 12) || 'G',
            tempo: cleanTempo(e.tempo),
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);
      if (list.length > 0) {
        out.push({
          type: 'rehearsal_list',
          heading: cleanStr(c.heading, 120) || 'Lista sugerida para ensayo',
          songs: list,
        });
      }
    } else if (c.type === 'guide_step') {
      const target = cleanStr(c.target, 32) as GuideTarget;
      const title = cleanStr(c.title, 120);
      if (!title || !VALID_GUIDE_TARGETS.has(target)) continue;
      out.push({
        type: 'guide_step',
        title,
        summary: cleanStr(c.summary, 200),
        target,
      });
    }
  }

  return out;
}

/** Extracts `{ reply, cards }` cleanly even if Gemini wraps JSON in ```json fences or returns plain text. */
export function extractAiPayload(
  rawText: string,
  validSongIds: Set<string>
): AiParsedResponse {
  const trimmed = (rawText || '').trim();
  if (!trimmed) {
    return { reply: 'No recibí respuesta del asistente. Intenta nuevamente.', cards: [] };
  }

  const candidates: string[] = [trimmed];
  const fenceMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  if (fenceMatch?.[1]) candidates.unshift(fenceMatch[1].trim());
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as Record<string, unknown>;
      if (parsed && typeof parsed.reply === 'string' && parsed.reply.trim()) {
        return {
          reply: parsed.reply.trim().slice(0, 4000),
          cards: sanitizeCards(parsed.cards, validSongIds),
        };
      }
    } catch {
      // try next candidate
    }
  }

  return {
    reply: trimmed.slice(0, 4000),
    cards: [],
  };
}
