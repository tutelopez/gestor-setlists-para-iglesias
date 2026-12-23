/**
 * How many notifications one account may send. The count lives in Firestore
 * (`pushLimits/{uid}`), which the app itself can neither read nor change.
 */

import { isLeader, type Caller } from './push-auth.mts';

const LEADER_PER_HOUR = 200;
const MUSICIAN_PER_HOUR = 30;
/** In total: asking to join is done once, and the rest is margin for a failed attempt. */
const JOIN_REQUESTS = 3;
const HOURS_TO_CLEAN = 48;

/** Counts this notification and says whether it may be sent. */
export async function withinPushLimit(
  projectId: string,
  accessToken: string,
  caller: Caller,
  now = Date.now()
): Promise<boolean> {
  const approved = caller.status === 'approved';
  const hour = Math.floor(now / 3600_000);
  const field = approved ? `h${hour}` : 'joinRequests';
  const limit = !approved ? JOIN_REQUESTS : isLeader(caller) ? LEADER_PER_HOUR : MUSICIAN_PER_HOUR;

  const database = `projects/${projectId}/databases/(default)`;
  // The increment is atomic, so several requests at once are all counted. The fields named in
  // the mask but not sent are deleted: the counts of past hours.
  const res = await fetch(`https://firestore.googleapis.com/v1/${database}/documents:commit`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      writes: [
        {
          update: { name: `${database}/documents/pushLimits/${caller.uid}`, fields: {} },
          updateMask: {
            fieldPaths: approved
              ? Array.from({ length: HOURS_TO_CLEAN }, (_, i) => `h${hour - 1 - i}`)
              : [],
          },
          updateTransforms: [{ fieldPath: field, increment: { integerValue: '1' } }],
        },
      ],
    }),
  });
  if (!res.ok) throw new Error(`Push limit error: ${res.status}`);
  const data = (await res.json()) as {
    writeResults?: Array<{ transformResults?: Array<{ integerValue?: string }> }>;
  };
  const count = Number(data.writeResults?.[0]?.transformResults?.[0]?.integerValue);
  return count <= limit;
}
