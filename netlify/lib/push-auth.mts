/**
 * Caller authentication and authorization for the `send-push` function.
 * Verifies the Firebase ID token with pure Web Crypto (no dependencies) and mirrors
 * the permissions that `firestore.rules` applies to `notifications`.
 */

export type Audience = 'all' | 'leaders' | 'uids';

export interface Caller {
  uid: string;
  role: string;
  status: string;
  name: string;
}

const JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const CLOCK_SKEW_SECONDS = 60;

/** Alerts a musician's own actions trigger, with the only audience each one may reach. */
const MUSICIAN_CATEGORIES: Record<string, Audience> = {
  leader_decline: 'leaders',
  leader_new_proposal: 'leaders',
  leader_access_request: 'leaders',
  all_new_study_song: 'all',
};

type SigningKey = JsonWebKey & { kid?: string };

let cachedKeys: { keys: SigningKey[]; expiresAt: number } | null = null;

async function getSigningKeys(): Promise<SigningKey[]> {
  if (cachedKeys && cachedKeys.expiresAt > Date.now()) return cachedKeys.keys;
  const res = await fetch(JWKS_URL);
  if (!res.ok) throw new Error(`Signing keys error: ${res.status}`);
  const { keys } = (await res.json()) as { keys: SigningKey[] };
  const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get('cache-control') || '')?.[1] ?? 0);
  cachedKeys = { keys, expiresAt: Date.now() + maxAge * 1000 };
  return keys;
}

function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
}

function decodeJsonPart(value: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(new TextDecoder().decode(base64UrlToBytes(value)));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

/** Returns the caller's uid, or null when the token is missing, forged, expired or from another project. */
export async function verifyFirebaseIdToken(
  authorization: string | null,
  projectId: string
): Promise<string | null> {
  const token = /^Bearer (\S+)$/i.exec(authorization || '')?.[1];
  const parts = token?.split('.');
  if (!parts || parts.length !== 3) return null;

  const [rawHeader, rawPayload, rawSignature] = parts;
  const header = decodeJsonPart(rawHeader);
  const payload = decodeJsonPart(rawPayload);
  if (!header || !payload || header.alg !== 'RS256' || typeof header.kid !== 'string') return null;

  const now = Math.floor(Date.now() / 1000);
  const { sub, aud, iss, exp, iat, auth_time: authTime } = payload;
  if (
    typeof sub !== 'string' ||
    !sub ||
    sub.length > 128 ||
    aud !== projectId ||
    iss !== `https://securetoken.google.com/${projectId}` ||
    typeof exp !== 'number' ||
    exp <= now ||
    typeof iat !== 'number' ||
    iat > now + CLOCK_SKEW_SECONDS ||
    typeof authTime !== 'number' ||
    authTime > now + CLOCK_SKEW_SECONDS
  ) {
    return null;
  }

  const jwk = (await getSigningKeys()).find((k) => k.kid === header.kid);
  if (!jwk) return null;

  let signature: Uint8Array<ArrayBuffer>;
  try {
    signature = base64UrlToBytes(rawSignature);
  } catch {
    return null;
  }
  const key = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );
  const valid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    key,
    signature,
    new TextEncoder().encode(`${rawHeader}.${rawPayload}`)
  );
  return valid ? sub : null;
}

export function isLeader(caller: Caller): boolean {
  return caller.status === 'approved' && (caller.role === 'admin' || caller.role === 'superadmin');
}

export function canSendPush(
  caller: Caller,
  category: string,
  audience: Audience | undefined
): boolean {
  if (isLeader(caller)) return true;
  if (caller.status === 'approved' && caller.role === 'musician') {
    return Object.hasOwn(MUSICIAN_CATEGORIES, category) && MUSICIAN_CATEGORIES[category] === audience;
  }
  // Someone who just signed up can only tell the leaders they are asking to join.
  return (
    caller.status === 'pending' && category === 'leader_access_request' && audience === 'leaders'
  );
}
