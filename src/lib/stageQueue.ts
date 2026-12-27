import type { ServicePlan, ServiceSongItem } from '../types';

export interface StageQueueContext {
  serviceId?: string;
  items: ServiceSongItem[];
  index: number;
}

/**
 * The queue with the setlist as it is saved now, so that a song added, removed or moved while the
 * atril is open is seen at once. The place follows the open song, and if that song is no longer in
 * the setlist, the queue stays as it was.
 */
export function currentQueue(
  queue: StageQueueContext | null | undefined,
  songId: string,
  services: Pick<ServicePlan, 'id' | 'items'>[]
): StageQueueContext | null {
  if (!queue) return null;
  const items = queue.serviceId && services.find((s) => s.id === queue.serviceId)?.items;
  if (!items) return queue;
  if (items[queue.index]?.songId === songId) return { ...queue, items };
  // The same song can be twice in a setlist: the nearest one is the one that was open
  const places = items.flatMap((item, index) => (item.songId === songId ? [index] : []));
  if (places.length === 0) return queue;
  const index = places.reduce((best, place) =>
    Math.abs(place - queue.index) < Math.abs(best - queue.index) ? place : best
  );
  return { ...queue, items, index };
}
