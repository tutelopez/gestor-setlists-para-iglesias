import { auth } from './firebase';
import type { RehearsalSong, Song } from '../types';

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

export interface AiChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  cards?: AiChatCard[];
  webUsed?: boolean;
  error?: boolean;
}

export interface AiChatReply {
  reply: string;
  cards: AiChatCard[];
  webUsed?: boolean;
  remainingToday?: number;
  mode?: string;
}

const DEFAULT_AI_URL = 'https://ipc-setlists-iglesia.netlify.app/.netlify/functions/ai-chat';

export async function askAiAssistant(params: {
  mode: 'firebase' | 'demo';
  message: string;
  history: Array<{ role: 'user' | 'model'; text: string }>;
  churchName: string;
  songs: Song[];
  rehearsalSongs: RehearsalSong[];
}): Promise<AiChatReply> {
  if (params.mode === 'demo') {
    return buildDemoFallbackReply(params.message, params.songs);
  }

  const idToken = await auth?.currentUser?.getIdToken().catch(() => '');
  if (!idToken) {
    throw new Error('Tu sesión expiró. Vuelve a iniciar sesión para usar el asistente.');
  }

  const endpoint =
    (import.meta.env.VITE_AI_API_URL as string | undefined)?.trim() || DEFAULT_AI_URL;

  const compactSongs = params.songs.slice(0, 180).map((s) => ({
    id: s.id,
    title: s.title,
    artist: s.artist,
    key: s.originalKey,
    tempo: s.tempo,
    tags: s.tags?.slice(0, 5),
    vocalists: s.vocalists?.slice(0, 4).map((v) => `${v.name}(${v.key})`),
    timesPlayed: s.timesPlayed,
    lastPlayedAt: s.lastPlayedAt,
  }));

  const compactRehearsal = params.rehearsalSongs
    .filter((r) => r.status === 'studying')
    .slice(0, 25)
    .map((r) => ({
      title: r.title,
      artist: r.artist,
      key: r.suggestedKey,
      kind: r.kind,
    }));

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      message: params.message,
      history: params.history.slice(-8),
      churchName: params.churchName,
      songs: compactSongs,
      rehearsalSongs: compactRehearsal,
    }),
  });

  const data = (await res.json().catch(() => ({}))) as Partial<AiChatReply> & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'No se pudo conectar con el asistente de IA.');
  }

  return {
    reply: data.reply || 'Listo.',
    cards: Array.isArray(data.cards) ? data.cards : [],
    webUsed: Boolean(data.webUsed),
    remainingToday: data.remainingToday,
    mode: data.mode,
  };
}

function buildDemoFallbackReply(message: string, songs: Song[]): AiChatReply {
  const lower = message.toLowerCase();
  if (lower.includes('ensayo') && (lower.includes('como') || lower.includes('cómo') || lower.includes('agreg'))) {
    return {
      reply:
        'Para agregar o proponer una canción para el ensayo:\n1. Entra a la pestaña Canciones y toca "Nuevas" arriba.\n2. Toca el botón "+ Proponer" abajo a la derecha.\n3. Elige "Canción nueva" (si no está en el repertorio) o "Repasar en el ensayo" (para buscar una del repertorio por título o letra).\n4. Elige el tono sugerido y envía.',
      cards: [
        {
          type: 'guide_step',
          title: 'Ir a Canciones → Nuevas',
          summary: 'Desde allí tocas + Proponer para enviarla al ensayo.',
          target: 'new_songs',
        },
      ],
    };
  }
  const sample = songs.slice(0, 5);
  return {
    reply:
      'Estás en Modo Demo local (sin conexión a Gemini). Cuando la app esté conectada a Firebase + GEMINI_API_KEY en Netlify, podré buscar en internet y conversar libremente. Aquí tienes canciones de tu repertorio demo:',
    cards: sample.map((s) => ({
      type: 'repertoire_song',
      songId: s.id,
      title: s.title,
      artist: s.artist,
      key: s.originalKey,
      tempo: s.tempo,
    })),
  };
}
