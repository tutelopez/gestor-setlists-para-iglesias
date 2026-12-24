/** Each device of a person has its own `pushTokens` record, so notices reach all of them. */

export interface DeviceRecord {
  id: string;
  token: string;
}

/** The same device keeps the same id, so turning notices on again does not add a record. */
export async function deviceRecordId(uid: string, token: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  const hex = Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
  return `${uid}_${hex.slice(0, 24)}`;
}

/**
 * Which of a person's records are left over from this same device: those with its token (there
 * used to be a single `{uid}_web` record per person) and the one it had before the token changed.
 */
export function outdatedRecords(
  mine: DeviceRecord[],
  current: DeviceRecord,
  previousId: string | null
): string[] {
  return mine
    .filter((r) => r.id !== current.id && (r.token === current.token || r.id === previousId))
    .map((r) => r.id);
}

const THIS_DEVICE_KEY = 'ipc_push_device';

/** Id of the record this device saved, if any. */
export function savedDeviceId(): string | null {
  try {
    return localStorage.getItem(THIS_DEVICE_KEY);
  } catch {
    return null;
  }
}

export function rememberDeviceId(id: string | null) {
  try {
    if (id) localStorage.setItem(THIS_DEVICE_KEY, id);
    else localStorage.removeItem(THIS_DEVICE_KEY);
  } catch {
    // Without storage, the server removes the record once the device stops answering
  }
}
