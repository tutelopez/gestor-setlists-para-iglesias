/**
 * Netlify Function (v2): Sends background FCM Push Notifications to registered devices.
 * Uses pure Web Crypto (zero external dependencies!) to mint a Google OAuth2 access token
 * from FIREBASE_SERVICE_ACCOUNT_JSON and calls FCM HTTP v1 API.
 *
 * If FIREBASE_SERVICE_ACCOUNT_JSON is not yet configured in Netlify env vars,
 * returns 200 with { dispatched: 0, mode: "in-app-only" } so in-app & SW notifications still work.
 */

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

function base64UrlEncode(input: Uint8Array | string): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function getGoogleAccessToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  );

  const pemBody = sa.private_key
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const derBytes = Uint8Array.from(atob(pemBody), (c) => c.charCodeAt(0));

  const cryptoKey = await crypto.subtle.importKey(
    'pkcs8',
    derBytes,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    new TextEncoder().encode(`${header}.${claim}`)
  );

  const jwt = `${header}.${claim}.${base64UrlEncode(new Uint8Array(signature))}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });

  if (!tokenRes.ok) {
    throw new Error(`OAuth token error: ${tokenRes.status}`);
  }
  const data = (await tokenRes.json()) as { access_token: string };
  return data.access_token;
}

export default async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  let body: { title?: string; body?: string; tokens?: string[]; url?: string };
  try {
    body = (await req.json()) as { title?: string; body?: string; tokens?: string[]; url?: string };
  } catch {
    return Response.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const title = (body.title || '').trim();
  const message = (body.body || '').trim();
  const tokens = Array.isArray(body.tokens) ? body.tokens.filter((t) => typeof t === 'string' && t.length > 20) : [];
  const url = body.url || '/';

  if (!title || !message) {
    return Response.json({ error: 'Missing title or body' }, { status: 400 });
  }

  const saRaw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!saRaw || tokens.length === 0) {
    return Response.json({
      ok: true,
      mode: 'in-app-only',
      dispatched: 0,
      reason: !saRaw ? 'FIREBASE_SERVICE_ACCOUNT_JSON not configured' : 'No FCM device tokens registered yet',
    });
  }

  try {
    const sa = JSON.parse(saRaw) as ServiceAccount;
    const accessToken = await getGoogleAccessToken(sa);
    const endpoint = `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`;

    const results = await Promise.allSettled(
      tokens.slice(0, 200).map((token) =>
        fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            message: {
              token,
              notification: { title, body: message },
              webpush: {
                notification: {
                  title,
                  body: message,
                  icon: '/ipc-logo.jpg',
                  badge: '/ipc-logo.jpg',
                },
                fcm_options: { link: url },
              },
            },
          }),
        })
      )
    );

    const dispatched = results.filter((r) => r.status === 'fulfilled' && r.value.ok).length;
    return Response.json({ ok: true, mode: 'fcm', dispatched, total: tokens.length });
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : 'FCM dispatch failed' },
      { status: 500 }
    );
  }
};
