/**
 * Netlify Function (v2): Free AI Worship Assistant powered by Google Gemini API.
 * - Verifies caller's Firebase ID token and ensures approved membership.
 * - Enforces per-user daily quota in Firestore (`aiLimits/{uid}`) to protect the free tier.
 * - Uses `gemini-2.5-flash` with automatic fallback to `gemini-2.5-flash-lite` on 429/overload.
 * - Combines Google Search Grounding (when available) + free iTunes catalog search for internet queries.
 */

import { getReadToken, readDocument, type ServiceAccount } from '../lib/firestore.mts';
import { isLeader, verifyFirebaseIdToken, type Caller } from '../lib/push-auth.mts';
import {
  buildSystemPrompt,
  extractAiPayload,
  extractMusicSearchTerm,
  wantsWebSearch,
  type CompactRehearsalItem,
  type CompactSongContext,
} from '../lib/ai-parse.mts';

const ALLOWED_ORIGINS = new Set([
  'https://ipc-ministerio-alabanza.web.app',
  'https://ipc-ministerio-alabanza.firebaseapp.com',
  'https://ipc-setlists-iglesia.netlify.app',
  'http://localhost:5173',
]);

const LEADER_DAILY_LIMIT = 50;
const MUSICIAN_DAILY_LIMIT = 50;
const DAYS_TO_CLEAN = 7;

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') || '';
  const allowOrigin = ALLOWED_ORIGINS.has(origin)
    ? origin
    : 'https://ipc-ministerio-alabanza.web.app';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  };
}

async function withinAiDailyLimit(
  projectId: string,
  accessToken: string,
  caller: Caller,
  now = Date.now()
): Promise<{ allowed: boolean; remaining: number; limit: number }> {
  const day = Math.floor(now / 86_400_000);
  const field = `d${day}`;
  const limit = isLeader(caller) ? LEADER_DAILY_LIMIT : MUSICIAN_DAILY_LIMIT;
  const database = `projects/${projectId}/databases/(default)`;

  const res = await fetch(`https://firestore.googleapis.com/v1/${database}/documents:commit`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      writes: [
        {
          update: { name: `${database}/documents/aiLimits/${caller.uid}`, fields: {} },
          updateMask: {
            fieldPaths: Array.from({ length: DAYS_TO_CLEAN }, (_, i) => `d${day - 1 - i}`),
          },
          updateTransforms: [{ fieldPath: field, increment: { integerValue: '1' } }],
        },
      ],
    }),
  });
  if (!res.ok) return { allowed: true, remaining: limit, limit };
  const data = (await res.json()) as {
    writeResults?: Array<{ transformResults?: Array<{ integerValue?: string }> }>;
  };
  const count = Number(data.writeResults?.[0]?.transformResults?.[0]?.integerValue || 1);
  return { allowed: count <= limit, remaining: Math.max(0, limit - count), limit };
}

/** Free iTunes catalog lookup sorted by newest release date for recent-song / artist queries. */
async function fetchItunesSnippets(message: string): Promise<string> {
  const term = extractMusicSearchTerm(message);
  if (!term || term.length < 2) return '';
  try {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=song&limit=12`;
    const res = await fetch(url);
    if (!res.ok) return '';
    const json = (await res.json()) as {
      results?: Array<{
        trackName?: string;
        artistName?: string;
        collectionName?: string;
        releaseDate?: string;
      }>;
    };
    const items = (json.results || [])
      .filter((r) => r.trackName && r.artistName)
      .sort((a, b) => (b.releaseDate || '').localeCompare(a.releaseDate || ''))
      .slice(0, 10);
    if (items.length === 0) return '';
    return items
      .map((r) => {
        const year = r.releaseDate ? r.releaseDate.slice(0, 10) : '';
        return `- ${r.trackName} — ${r.artistName}${r.collectionName ? ` (${r.collectionName})` : ''}${year ? ` [${year}]` : ''}`;
      })
      .join('\n');
  } catch {
    return '';
  }
}

interface HistoryTurn {
  role: 'user' | 'model';
  text: string;
}

async function callGemini(params: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  history: HistoryTurn[];
  message: string;
  useGoogleSearch: boolean;
}): Promise<{ ok: boolean; status: number; text: string; webUsed: boolean }> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${params.model}:generateContent?key=${encodeURIComponent(params.apiKey)}`;
  const contents = [
    ...params.history.slice(-8).map((h) => ({
      role: h.role,
      parts: [{ text: h.text.slice(0, 1500) }],
    })),
    { role: 'user', parts: [{ text: params.message.slice(0, 1500) }] },
  ];

  const payload: Record<string, unknown> = {
    system_instruction: { parts: [{ text: params.systemPrompt }] },
    contents,
    generationConfig: {
      temperature: 0.45,
      maxOutputTokens: 1400,
      // When Google Search grounding is off, ask for JSON directly for maximum reliability
      ...(params.useGoogleSearch ? {} : { responseMimeType: 'application/json' }),
    },
  };
  if (params.useGoogleSearch) {
    payload.tools = [{ google_search: {} }];
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    return { ok: false, status: res.status, text: '', webUsed: false };
  }

  const data = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
      groundingMetadata?: { webSearchQueries?: string[] };
    }>;
  };
  const cand = data.candidates?.[0];
  const text = (cand?.content?.parts || [])
    .map((p) => p.text || '')
    .join('\n')
    .trim();
  const webUsed = Boolean(
    params.useGoogleSearch && cand?.groundingMetadata?.webSearchQueries?.length
  );
  return { ok: Boolean(text), status: res.status, text, webUsed };
}

/** OpenAI-compatible chat completion helper (works for Groq, OpenRouter free tier, and OpenAI). */
async function callOpenAiCompatible(params: {
  endpoint: string;
  apiKey: string;
  model: string;
  systemPrompt: string;
  history: HistoryTurn[];
  message: string;
  extraHeaders?: Record<string, string>;
  forceJson?: boolean;
}): Promise<{ ok: boolean; status: number; text: string }> {
  const messages = [
    { role: 'system', content: params.systemPrompt },
    ...params.history.slice(-8).map((h) => ({
      role: h.role === 'model' ? 'assistant' : 'user',
      content: h.text.slice(0, 1500),
    })),
    { role: 'user', content: params.message.slice(0, 1500) },
  ];

  const payload: Record<string, unknown> = {
    model: params.model,
    messages,
    temperature: 0.45,
    max_tokens: 1400,
  };
  if (params.forceJson !== false) {
    payload.response_format = { type: 'json_object' };
  }

  const res = await fetch(params.endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
      'Content-Type': 'application/json',
      ...(params.extraHeaders || {}),
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) return { ok: false, status: res.status, text: '' };
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = (data.choices?.[0]?.message?.content || '').trim();
  return { ok: Boolean(text), status: res.status, text };
}

export default async (req: Request) => {
  const headers = corsHeaders(req);

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers });
  }
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405, headers });
  }

  let body: {
    message?: string;
    history?: HistoryTurn[];
    churchName?: string;
    songs?: CompactSongContext[];
    rehearsalSongs?: CompactRehearsalItem[];
  };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'JSON inválido' }, { status: 400, headers });
  }

  const message = (body.message || '').trim();
  if (!message) {
    return Response.json({ error: 'Escribe una pregunta para el asistente.' }, { status: 400, headers });
  }

  const saRaw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!saRaw) {
    return Response.json(
      { error: 'Servidor sin credenciales de Firebase configuradas.' },
      { status: 503, headers }
    );
  }

  try {
    const sa = JSON.parse(saRaw) as ServiceAccount;
    const uid = await verifyFirebaseIdToken(req.headers.get('authorization'), sa.project_id);
    if (!uid) {
      return Response.json({ error: 'Inicia sesión para usar el asistente.' }, { status: 401, headers });
    }

    const accessToken = await getReadToken(sa);
    const userDoc = await readDocument(sa.project_id, accessToken, `users/${uid}`);
    const caller: Caller = {
      uid,
      role: String(userDoc?.role || 'musician'),
      status: String(userDoc?.status || 'pending'),
      name: String(userDoc?.displayName || 'Integrante'),
    };
    if (caller.status !== 'approved') {
      return Response.json({ error: 'Tu cuenta aún no está aprobada.' }, { status: 403, headers });
    }

    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    const openrouterKey = (process.env.OPENROUTER_API_KEY || '').trim();
    const groqKey = (process.env.GROQ_API_KEY || '').trim();
    const openaiKey = (process.env.OPENAI_API_KEY || '').trim();
    if (!apiKey && !openrouterKey && !groqKey && !openaiKey) {
      return Response.json(
        {
          ok: true,
          mode: 'unconfigured',
          reply:
            'El asistente de IA aún no tiene configurada una clave gratuita (GEMINI_API_KEY, OPENROUTER_API_KEY o GROQ_API_KEY) en Netlify.',
          cards: [],
        },
        { headers }
      );
    }

    const quota = await withinAiDailyLimit(sa.project_id, accessToken, caller);
    if (!quota.allowed) {
      return Response.json(
        {
          ok: false,
          error: `Alcanzaste tu límite de ${quota.limit} consultas diarias al asistente. Mañana se renueva automáticamente.`,
        },
        { status: 429, headers }
      );
    }

    const songs = Array.isArray(body.songs) ? body.songs.slice(0, 180) : [];
    const rehearsalSongs = Array.isArray(body.rehearsalSongs)
      ? body.rehearsalSongs.slice(0, 25)
      : [];
    const history = Array.isArray(body.history)
      ? body.history.filter(
          (h): h is HistoryTurn =>
            Boolean(h) &&
            (h.role === 'user' || h.role === 'model') &&
            typeof h.text === 'string' &&
            h.text.trim().length > 0
        )
      : [];

    const needsWeb = wantsWebSearch(message);
    const itunesSnippets = needsWeb ? await fetchItunesSnippets(message) : '';

    const systemPrompt = buildSystemPrompt({
      churchName: (body.churchName || 'Iglesia Puerta del Cielo').slice(0, 120),
      userRole: caller.role,
      userName: caller.name,
      songs,
      rehearsalSongs,
      webSnippets: itunesSnippets || undefined,
    });

    // Try current Gemini Flash models (with Google Search if web query), falling back cleanly
    const attempts: Array<{ model: string; useGoogleSearch: boolean }> = needsWeb
      ? [
          { model: 'gemini-3.5-flash-lite', useGoogleSearch: true },
          { model: 'gemini-3.5-flash', useGoogleSearch: true },
          { model: 'gemini-3.5-flash-lite', useGoogleSearch: false },
          { model: 'gemini-flash-lite-latest', useGoogleSearch: false },
        ]
      : [
          { model: 'gemini-3.5-flash-lite', useGoogleSearch: false },
          { model: 'gemini-3.5-flash', useGoogleSearch: false },
          { model: 'gemini-flash-lite-latest', useGoogleSearch: false },
        ];

    let result: { ok: boolean; status: number; text: string; webUsed: boolean } | null = null;
    let usedModel = '';

    if (apiKey) {
      for (const attempt of attempts) {
        const res = await callGemini({
          apiKey,
          model: attempt.model,
          systemPrompt,
          history,
          message,
          useGoogleSearch: attempt.useGoogleSearch,
        });
        if (res.ok) {
          result = res;
          usedModel = attempt.model;
          break;
        }
      }
    }

    // Automatic free backup #1: OpenRouter (`openrouter/free` auto-routes to available free models)
    if ((!result || !result.ok) && openrouterKey) {
      const orRes = await callOpenAiCompatible({
        endpoint: 'https://openrouter.ai/api/v1/chat/completions',
        apiKey: openrouterKey,
        model: 'openrouter/free',
        systemPrompt,
        history,
        message,
        forceJson: false,
        extraHeaders: {
          'HTTP-Referer': 'https://ipc-ministerio-alabanza.web.app',
          'X-Title': 'Iglesia Puerta del Cielo Setlists',
        },
      });
      if (orRes.ok) {
        result = { ...orRes, webUsed: false };
        usedModel = 'openrouter:free';
      }
    }

    // Automatic free backup #2: Groq (Llama 3.3 70B) when Gemini hits quota or is unavailable
    if ((!result || !result.ok) && groqKey) {
      const groqRes = await callOpenAiCompatible({
        endpoint: 'https://api.groq.com/openai/v1/chat/completions',
        apiKey: groqKey,
        model: 'llama-3.3-70b-versatile',
        systemPrompt,
        history,
        message,
      });
      if (groqRes.ok) {
        result = { ...groqRes, webUsed: false };
        usedModel = 'groq:llama-3.3-70b-versatile';
      }
    }

    // Automatic optional backup #2: OpenAI / ChatGPT (gpt-4o-mini) if configured
    if ((!result || !result.ok) && openaiKey) {
      const openaiRes = await callOpenAiCompatible({
        endpoint: 'https://api.openai.com/v1/chat/completions',
        apiKey: openaiKey,
        model: 'gpt-4o-mini',
        systemPrompt,
        history,
        message,
      });
      if (openaiRes.ok) {
        result = { ...openaiRes, webUsed: false };
        usedModel = 'openai:gpt-4o-mini';
      }
    }

    if (!result || !result.ok) {
      return Response.json(
        {
          error:
            'El asistente de IA está temporalmente ocupado o alcanzó la cuota por minuto. Intenta de nuevo en unos segundos.',
        },
        { status: 503, headers }
      );
    }

    const validSongIds = new Set(songs.map((s) => s.id));
    const parsed = extractAiPayload(result.text, validSongIds);

    return Response.json(
      {
        ok: true,
        mode: 'gemini',
        model: usedModel,
        webUsed: result.webUsed || Boolean(itunesSnippets),
        remainingToday: quota.remaining,
        reply: parsed.reply,
        cards: parsed.cards,
      },
      { headers }
    );
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : 'Error interno del asistente.' },
      { status: 500, headers }
    );
  }
};
