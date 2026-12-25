import type { Rect, WorldRect } from './types';

export function place(r: Rect, x: number, y: number, facing: 1 | -1): WorldRect {
  return { x: x + (facing === 1 ? r[0] : -r[0] - r[2]), y: y + r[1], w: r[2], h: r[3] };
}
export const overlaps = (a: WorldRect, b: WorldRect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export function intersection(a: WorldRect, b: WorldRect): WorldRect {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
  return { x, y, w: Math.min(a.x + a.w, b.x + b.w) - x, h: Math.min(a.y + a.h, b.y + b.h) - y };
}
