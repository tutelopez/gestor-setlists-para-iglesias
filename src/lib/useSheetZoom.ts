import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export const MAX_ZOOM = 4;
const clamp = (zoom: number) => Math.min(MAX_ZOOM, Math.max(1, zoom));

const spread = ([a, b]: TouchList) =>
  Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);

/** Zoom of what is inside a box that scrolls, with two fingers, a double tap or buttons. */
export function useSheetZoom() {
  const boxRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const zoomRef = useRef(1);
  /** The point that stays under the fingers, as a part of the content. */
  const heldRef = useRef<{ left: number; top: number; x: number; y: number } | null>(null);

  const zoomTo = (next: number, clientX?: number, clientY?: number) => {
    const box = boxRef.current;
    if (!box || clamp(next) === zoomRef.current) return;
    const rect = box.getBoundingClientRect();
    const x = clientX === undefined ? box.clientWidth / 2 : clientX - rect.left;
    const y = clientY === undefined ? box.clientHeight / 2 : clientY - rect.top;
    heldRef.current = {
      left: (box.scrollLeft + x) / box.scrollWidth,
      top: (box.scrollTop + y) / box.scrollHeight,
      x,
      y,
    };
    zoomRef.current = clamp(next);
    setZoom(zoomRef.current);
  };

  useLayoutEffect(() => {
    const box = boxRef.current;
    const held = heldRef.current;
    heldRef.current = null;
    if (!box || !held) return;
    box.scrollLeft = held.left * box.scrollWidth - held.x;
    box.scrollTop = held.top * box.scrollHeight - held.y;
  }, [zoom]);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    let pinch: { apart: number; zoom: number } | null = null;
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      if (e.cancelable) e.preventDefault(); // Not the zoom of the browser
      pinch = { apart: Math.max(1, spread(e.touches)), zoom: zoomRef.current };
    };
    const onMove = (e: TouchEvent) => {
      if (!pinch || e.touches.length !== 2) return;
      if (e.cancelable) e.preventDefault();
      const [a, b] = e.touches;
      zoomTo(
        (pinch.zoom * spread(e.touches)) / pinch.apart,
        (a.clientX + b.clientX) / 2,
        (a.clientY + b.clientY) / 2
      );
    };
    const onEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) pinch = null;
    };
    box.addEventListener('touchstart', onStart, { passive: false });
    box.addEventListener('touchmove', onMove, { passive: false });
    box.addEventListener('touchend', onEnd);
    box.addEventListener('touchcancel', onEnd);
    return () => {
      box.removeEventListener('touchstart', onStart);
      box.removeEventListener('touchmove', onMove);
      box.removeEventListener('touchend', onEnd);
      box.removeEventListener('touchcancel', onEnd);
    };
  }, []);

  return { boxRef, zoom, zoomTo };
}
