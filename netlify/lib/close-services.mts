import {
  CLOSING_WINDOW_MS,
  closesAt,
  countChange,
  SERVICE_MS,
  sessionsOf,
} from '../../src/lib/closing.ts';
import { LIVE_GUIDES, liveSessionId } from '../../src/lib/live.ts';
import type { LiveSession, ServicePlan } from '../../src/types.ts';
import { readCollection, toPlainObject, type Fields } from './firestore.mts';

interface ServiceDoc {
  name: string;
  updateTime?: string;
  fields?: Fields;
}

/**
 * Closes the services that no leader closed: they go to the history, their songs are counted
 * and whatever was left live is turned off. Each one is saved whole or not at all.
 */
export async function closeForgottenServices(
  projectId: string,
  token: string,
  docs: ServiceDoc[],
  startOf: (date: string, time: string) => number | null,
  nowMs: number
): Promise<void> {
  const due = docs.flatMap(({ name, updateTime, fields }) => {
    const service = toPlainObject(fields) as unknown as ServicePlan;
    const startMs = startOf(service.endDate || service.date || '', service.time || '10:00');
    const isDue =
      startMs !== null &&
      !service.finishedAt &&
      nowMs > startMs + SERVICE_MS &&
      nowMs < startMs + CLOSING_WINDOW_MS;
    return isDue ? [{ name, updateTime, service, startMs }] : [];
  });
  if (due.length === 0) return;

  const [live, songs] = await Promise.all([
    readCollection(projectId, token, 'liveSessions'),
    readCollection(projectId, token, 'songs'),
  ]);
  const known = new Set(songs.map((s) => s.id));
  const root = `projects/${projectId}/databases/(default)/documents`;
  const now = new Date(nowMs).toISOString();
  const str = (value: string) => ({ stringValue: value });

  for (const { name, updateTime, service, startMs } of due) {
    const own = (live as unknown as LiveSession[]).filter((s) => s.groupId === service.groupId);
    // Both have the same shape, and here it doesn't matter who directs
    const sessions = { leader: own[0] || null, media: own[1] || null };
    if (nowMs <= closesAt(service, startMs, sessions)) continue;

    const { played, added } = countChange(service.items || [], service.countedSongIds);
    const writes: object[] = [
      {
        update: {
          name,
          fields: {
            finishedAt: str(now),
            updatedAt: str(now),
            countedSongIds: { arrayValue: { values: played.map(str) } },
          },
        },
        updateMask: { fieldPaths: ['finishedAt', 'updatedAt', 'countedSongIds'] },
        // A leader may be closing it, or changing its songs, right now
        ...(updateTime && { currentDocument: { updateTime } }),
      },
      ...added
        .filter((id) => known.has(id))
        .map((id) => ({
          update: {
            name: `${root}/songs/${id}`,
            fields: { lastPlayedAt: str(service.date), updatedAt: str(now) },
          },
          updateMask: { fieldPaths: ['lastPlayedAt', 'updatedAt'] },
          updateTransforms: [{ fieldPath: 'timesPlayed', increment: { integerValue: '1' } }],
          currentDocument: { exists: true },
        })),
    ];
    if (sessionsOf(service, sessions).length > 0) {
      for (const guide of LIVE_GUIDES) {
        const id = liveSessionId(service.groupId, guide);
        writes.push({ delete: `${root}/liveSessions/${id}` });
      }
    }
    const res = await fetch(`https://firestore.googleapis.com/v1/${root}:commit`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ writes }),
    });
    if (!res.ok) console.error(`Failed to close ${name}:`, res.status, await res.text());
  }
}
