/** The devices that receive notifications: one `pushTokens` document each. */

export interface Device {
  uid: string;
  token: string;
  /** Full Firestore name of its document. */
  name: string;
  updateTime: string;
  savedAt: string;
  /** "Silenciar recordatorios" is on there: only the urgent notices go out. */
  muted: boolean;
}

interface TokenDoc {
  name?: string;
  updateTime?: string;
  fields?: Record<string, { stringValue?: string; booleanValue?: boolean }>;
}

const APP_URL = 'https://ipc-ministerio-alabanza.web.app/';
/** Anyone can save their own devices, so there is a limit to how many one person can add. */
const MAX_DEVICES_PER_PERSON = 10;

/** Every device that can get a notice, most recently saved first. Throws if they can't be read. */
export async function readDevices(
  baseFs: string,
  authHeader: Record<string, string>
): Promise<Device[]> {
  const saved: Device[] = [];
  let pageToken = '';
  do {
    const page = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
    const res = await fetch(`${baseFs}/pushTokens?pageSize=300${page}`, { headers: authHeader });
    if (!res.ok) throw new Error(`Push tokens error: ${res.status}`);
    const data = (await res.json()) as { documents?: TokenDoc[]; nextPageToken?: string };
    for (const doc of data.documents || []) {
      const token = doc.fields?.token?.stringValue ?? '';
      const uid = doc.fields?.uid?.stringValue ?? '';
      if (!uid || token.length <= 20) continue;
      saved.push({
        uid,
        token,
        name: doc.name ?? '',
        updateTime: doc.updateTime ?? '',
        savedAt: doc.fields?.updatedAt?.stringValue ?? '',
        muted: doc.fields?.muteReminders?.booleanValue === true,
      });
    }
    pageToken = data.nextPageToken ?? '';
  } while (pageToken);

  saved.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  // On a shared tablet, only the last person who used it gets their notices there
  const seen = new Set<string>();
  const perPerson = new Map<string, number>();
  return saved.filter(({ token, uid }) => {
    if (seen.has(token)) return false;
    seen.add(token);
    const count = (perPerson.get(uid) ?? 0) + 1;
    perPerson.set(uid, count);
    return count <= MAX_DEVICES_PER_PERSON;
  });
}

/** Google says so when the app was uninstalled or the permission was taken away. */
async function noLongerExists(res: Response): Promise<boolean> {
  if (res.status !== 404) return false;
  const data = (await res.json().catch(() => null)) as {
    error?: { details?: { errorCode?: string }[] };
  } | null;
  return Boolean(data?.error?.details?.some((d) => d.errorCode === 'UNREGISTERED'));
}

async function removeDevice(device: Device, authHeader: Record<string, string>) {
  if (!device.name || !device.updateTime) return;
  // If the device was saved again after it was read, it stays
  const unchanged = `currentDocument.updateTime=${encodeURIComponent(device.updateTime)}`;
  await fetch(`https://firestore.googleapis.com/v1/${device.name}?${unchanged}`, {
    method: 'DELETE',
    headers: authHeader,
  });
}

/** Sends one notice to each device and returns how many got it. */
export async function sendToDevices(
  projectId: string,
  authHeader: Record<string, string>,
  devices: Device[],
  notice: { title: string; body: string; link?: string }
): Promise<number> {
  const { title, body, link = APP_URL } = notice;
  const results = await Promise.allSettled(
    devices.map(async (device) => {
      const res = await fetch(
        `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`,
        {
          method: 'POST',
          headers: { ...authHeader, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: {
              token: device.token,
              notification: { title, body },
              data: { url: link }, // What the service worker of the app opens on a tap
              webpush: {
                headers: { Urgency: 'high' }, // So that a sleeping phone doesn't hold it back
                notification: {
                  title,
                  body,
                  icon: `${APP_URL}logo-192.png`,
                  badge: `${APP_URL}badge-96.png`,
                },
                fcm_options: { link },
              },
            },
          }),
        }
      );
      if (await noLongerExists(res)) await removeDevice(device, authHeader);
      return res.ok;
    })
  );
  return results.filter((r) => r.status === 'fulfilled' && r.value).length;
}
