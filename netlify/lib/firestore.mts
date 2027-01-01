/** Reads Firestore with the service account, through its REST API. */

export interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

type Value = Record<string, any>;
export type Fields = Record<string, Value>;

const PAGE_SIZE = 300;

const base64Url = (data: string | ArrayBuffer) =>
  Buffer.from(data as string).toString('base64url');

export async function getReadToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${base64Url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  )}`;
  const key = await crypto.subtle.importKey(
    'pkcs8',
    Buffer.from(sa.private_key.replace(/-----[A-Z ]+-----|\s+/g, ''), 'base64'),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(unsigned)
  );
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${base64Url(signature)}`,
    }),
  });
  if (!res.ok) throw new Error(`OAuth error: ${res.status}`);
  return ((await res.json()) as { access_token: string }).access_token;
}

const documentsUrl = (projectId: string) =>
  `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;

function toPlain(value: Value): unknown {
  if ('integerValue' in value) return Number(value.integerValue);
  if ('arrayValue' in value) return (value.arrayValue.values || []).map(toPlain);
  if ('mapValue' in value) return toPlainObject(value.mapValue.fields);
  return Object.values(value)[0];
}

/** What the app itself would read: `{ title: { stringValue: 'x' } }` becomes `{ title: 'x' }`. */
export function toPlainObject(fields: Fields = {}): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, toPlain(value)]));
}

/** Every document of a collection. It fails rather than return only some of them. */
export async function readCollection(
  projectId: string,
  token: string,
  name: string
): Promise<Record<string, unknown>[]> {
  const docs: Record<string, unknown>[] = [];
  let pageToken = '';
  do {
    const query = new URLSearchParams({ pageSize: String(PAGE_SIZE) });
    if (pageToken) query.set('pageToken', pageToken);
    const res = await fetch(`${documentsUrl(projectId)}/${name}?${query}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error(`Reading ${name}: ${res.status}`);
    const page = (await res.json()) as {
      documents?: { fields?: Fields }[];
      nextPageToken?: string;
    };
    docs.push(...(page.documents || []).map((d) => toPlainObject(d.fields)));
    pageToken = page.nextPageToken || '';
  } while (pageToken);
  return docs;
}

/** Null when the document does not exist. */
export async function readDocument(
  projectId: string,
  token: string,
  path: string
): Promise<Record<string, unknown> | null> {
  const res = await fetch(`${documentsUrl(projectId)}/${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Reading ${path.split('/')[0]}: ${res.status}`);
  return toPlainObject(((await res.json()) as { fields?: Fields }).fields);
}

export interface RawDocument {
  name: string;
  updateTime?: string;
  fields?: Fields;
}

/** The documents whose text field is between two values. Only those count as reads. */
export async function queryRange(
  projectId: string,
  token: string,
  collection: string,
  field: string,
  from: string,
  to?: string
): Promise<RawDocument[]> {
  const limit = (op: string, value: string) => ({
    fieldFilter: { field: { fieldPath: field }, op, value: { stringValue: value } },
  });
  const filters = [limit('GREATER_THAN_OR_EQUAL', from)];
  if (to) filters.push(limit('LESS_THAN_OR_EQUAL', to));
  const res = await fetch(`${documentsUrl(projectId)}:runQuery`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: collection }],
        where: { compositeFilter: { op: 'AND', filters } },
      },
    }),
  });
  if (!res.ok) throw new Error(`Querying ${collection}: ${res.status}`);
  const rows = (await res.json()) as { document?: RawDocument }[];
  return rows.flatMap((row) => row.document || []);
}
