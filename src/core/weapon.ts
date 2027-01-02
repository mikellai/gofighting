import { CHARS, moveOf } from '../data/moves';
import { activeSegment } from './boxes';
import type { Blade, BladeTrack, FighterState, MoveDef, Rect, Surf, WeaponDef, WorldRect } from './types';

/**
 * 武器角色共用的刀刃判定：只看刀根到刀尖的膠囊，與畫面上的刀身一致。
 * 角色在 CharDef.weapon 提供各動作的刀刃座標，招式以 blade 指定動作即可使用；兩者缺一就沿用一般攻擊框。
 * 刀身不是受擊框；只有有效段會產生判定，其餘步數的刀刃只供畫面與除錯使用。
 */
export interface Edge { ax: number; ay: number; bx: number; by: number }
/** 一步內刀刃掃過的各個位置；u 為這一步內的時間比例，兩把刀依它比較先後 */
export interface Sweep { u: number; e: Edge }
const STEPS = 6;

export const weaponOf = (f: FighterState): WeaponDef | undefined => CHARS[f.char].weapon;

/** 目前步數所在的影格；與畫面 attackFrame 的分配方式相同 */
const pick = <T>(l: readonly (T | null)[], k: number, len: number): T | null => (l.length ? l[Math.max(0, Math.min(l.length - 1, Math.floor((k * l.length) / Math.max(1, len))))] : null);
export const bladeOf = (t: BladeTrack, m: MoveDef, moveT: number): Blade | null => pickCell<Blade>(t, m, moveT);
/** 依起手、有效、收招分段的每格資料，取出目前步數的那一格 */
export function pickCell<T>(t: { readonly s: readonly (T | null)[]; readonly a: readonly (T | null)[]; readonly r: readonly (T | null)[] }, m: MoveDef, moveT: number): T | null {
  const k = moveT - 1;
  return k < m.startup ? pick(t.s, k, m.startup) : k < m.startup + m.active ? pick(t.a, k - m.startup, m.active) : pick(t.r, k - m.startup - m.active, m.recovery);
}
export const toWorld = (b: Blade, x: number, y: number, facing: 1 | -1): Edge => ({ ax: x + b[0] * facing, ay: y + b[1], bx: x + b[2] * facing, by: y + b[3] });

/** 畫面上的刀刃位置（世界座標）；看不到刀身時為 null */
export function edgeNow(f: FighterState): Edge | null {
  const w = weaponOf(f); if (!w || f.state !== 'attack' || !f.move) return null;
  // 鎚頭離手時，兵器就是鎖鏈末端的鎚頭
  if (f.hammer?.mode === 'out') { const h = f.hammer; return { ax: h.x, ay: h.y, bx: h.x, by: h.y }; }
  const m = moveOf(f.char, f.move), t = w.tracks[m.blade ?? m.anim ?? m.id], b = t && bladeOf(t, m, f.moveT);
  return b ? toWorld(b, f.x, f.y, f.facing) : null;
}

/** 兩個姿勢之間的刀刃：刀根走直線，刀身依較短的方向旋轉，高速揮刀才不會跳過中間的對手 */
function between(a: Edge, b: Edge, u: number): Edge {
  const la = Math.hypot(a.bx - a.ax, a.by - a.ay), lb = Math.hypot(b.bx - b.ax, b.by - b.ay), ta = Math.atan2(a.by - a.ay, a.bx - a.ax); let d = Math.atan2(b.by - b.ay, b.bx - b.ax) - ta;
  if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
  const ax = a.ax + (b.ax - a.ax) * u, ay = a.ay + (b.ay - a.ay) * u, l = la + (lb - la) * u, t = ta + d * u;
  return { ax, ay, bx: ax + Math.cos(t) * l, by: ay + Math.sin(t) * l };
}

/**
 * 這一步有效的刀刃。上一步也在有效期時由上一個位置掃過來；有效期的第一步只看目前位置，
 * 不會從待機或舉刀的位置一路掃過。已用掉的段、飛行物與沒有刀刃資料的招式都回傳 null。
 */
export function strikeOf(f: FighterState, prevX: number, prevY: number): { m: MoveDef; seg: number; sweep: Sweep[] } | null {
  const w = weaponOf(f); if (!w || f.state !== 'attack' || !f.move) return null;
  const m = moveOf(f.char, f.move), seg = activeSegment(m, f.moveT), h = m.chain && f.hammer;
  if (h) {
    // 離手的鎚頭：上一步與這一步之間掃過的圓；第一步由手邊甩出，貼身的對手也打得到。鎖鏈沒有判定
    if (h.mode !== 'out' || seg < 0 || f.segHit & (1 << seg) || m.hits[seg].wide) return null;
    const on = activeSegment(m, f.moveT - 1) >= 0, n = STEPS, fx = on ? h.px : h.sx, fy = on ? h.py : h.sy;
    return { m, seg, sweep: Array.from({ length: n }, (_, i) => { const u = (i + 1) / n, x = fx + (h.x - fx) * u, y = fy + (h.y - fy) * u; return { u, e: { ax: x, ay: y, bx: x, by: y } }; }) };
  }
  const t = m.blade ? w.tracks[m.blade] : undefined;
  if (!t || seg < 0 || f.segHit & (1 << seg) || m.hits[seg].bird || m.hits[seg].wide) return null;
  const b = bladeOf(t, m, f.moveT); if (!b) return null;
  const now = toWorld(b, f.x, f.y, f.facing), q = activeSegment(m, f.moveT - 1) >= 0 ? bladeOf(t, m, f.moveT - 1) : null;
  if (!q) return { m, seg, sweep: [{ u: 1, e: now }] };
  const was = toWorld(q, prevX, prevY, f.facing);
  return { m, seg, sweep: Array.from({ length: STEPS }, (_, i) => { const u = (i + 1) / STEPS; return { u, e: u === 1 ? now : between(was, now, u) }; }) };
}

/** 場上的浪：中心（世界座標）、寬度、第幾格，以及有效期間的攻擊框 */
export function surfOf(f: FighterState): { art: Surf['art']; seg: number; x: number; y: number; w: number; cel: number; box: WorldRect | null }[] {
  const q = f.state === 'attack' && f.move ? moveOf(f.char, f.move).surf : undefined; if (!q) return [];
  return q.at.flatMap((at, seg) => {
    const t = f.moveT - at; if (t < 0 || t >= q.life) return [];
    const w = q.cell * q.size[seg], cel = Math.min(q.cels.length - 1, Math.floor((t * q.cels.length) / q.life)), x = f.x + (q.gap + w * 0.45 + q.push * t) * f.facing, y = f.y + 4 - w * q.sit, [l, r, top, low] = q.cels[cel];
    return [{ art: q.art, seg, x, y, w, cel, box: t >= q.live[0] && t <= q.live[1] && !(f.segHit & (1 << seg)) ? { x: x + (f.facing === 1 ? l : -r) * w, y: y + top * w, w: (r - l) * w, h: (low - top) * w } : null }];
  });
}

const DOTS = 12;
/** 膠囊與矩形的交疊；回傳交疊部分的中點 */
export function edgeHits(e: Edge, r: number, b: WorldRect): { x: number; y: number } | null {
  let n = 0, x = 0, y = 0;
  for (let i = 0; i <= DOTS; i++) {
    const px = e.ax + ((e.bx - e.ax) * i) / DOTS, py = e.ay + ((e.by - e.ay) * i) / DOTS, cx = Math.max(b.x, Math.min(b.x + b.w, px)), cy = Math.max(b.y, Math.min(b.y + b.h, py));
    if (Math.hypot(px - cx, py - cy) > r) continue;
    n++; x += cx; y += cy;
  }
  return n ? { x: x / n, y: y / n } : null;
}
/** 掃過的刀刃最早碰到哪個受擊框 */
export function sweepHits(s: readonly Sweep[], r: number, boxes: readonly WorldRect[]): { x: number; y: number; u: number } | null {
  for (const q of s) {
    let best: { x: number; y: number; u: number } | null = null, near = Infinity;
    for (const b of boxes) { const p = edgeHits(q.e, r, b), d = p ? Math.hypot(p.x - q.e.bx, p.y - q.e.by) : Infinity; if (p && d < near) { near = d; best = { ...p, u: q.u }; } }
    if (best) return best;
  }
  return null;
}

/** 點到線段的最近點 */
const nearest = (e: Edge, x: number, y: number): readonly [number, number] => {
  const dx = e.bx - e.ax, dy = e.by - e.ay, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((x - e.ax) * dx + (y - e.ay) * dy) / l)) : 0;
  return [e.ax + dx * t, e.ay + dy * t];
};
/** 兩段刀刃的距離與最接近處；相交時距離為 0 */
export function edgeGap(p: Edge, q: Edge): { d: number; x: number; y: number } {
  const rx = p.bx - p.ax, ry = p.by - p.ay, sx = q.bx - q.ax, sy = q.by - q.ay, k = rx * sy - ry * sx;
  if (Math.abs(k) > 1e-9) {
    const t = ((q.ax - p.ax) * sy - (q.ay - p.ay) * sx) / k, u = ((q.ax - p.ax) * ry - (q.ay - p.ay) * rx) / k;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return { d: 0, x: p.ax + rx * t, y: p.ay + ry * t };
  }
  let best = { d: Infinity, x: 0, y: 0 };
  for (const [e, x, y] of [[q, p.ax, p.ay], [q, p.bx, p.by], [p, q.ax, q.ay], [p, q.bx, q.by]] as const) { const [cx, cy] = nearest(e, x, y), d = Math.hypot(x - cx, y - cy); if (d < best.d) best = { d, x: (x + cx) / 2, y: (y + cy) / 2 }; }
  return best;
}
/** 兩把刀在這一步最早相交的時刻與位置；r 為兩者半徑和 */
export function sweepMeets(a: readonly Sweep[], b: readonly Sweep[], r: number): { u: number; x: number; y: number } | null {
  const at = (s: readonly Sweep[], u: number): Edge | undefined => (s.length === 1 ? (u === 1 ? s[0].e : undefined) : s.find((q) => q.u === u)?.e);
  for (const { u } of a.length >= b.length ? a : b) { const p = at(a, u), q = at(b, u); if (!p || !q) continue; const g = edgeGap(p, q); if (g.d <= r) return { u, x: g.x, y: g.y }; }
  return null;
}

/** 各有效格刀刃的外框；招式的 box 取自這裡，供電腦與距離估計使用，不參與判定 */
export function bladeBounds(l: readonly (Blade | null)[], r: number): Rect {
  const b = l.filter((q): q is Blade => q !== null), xs = b.flatMap((q) => [q[0], q[2]]), ys = b.flatMap((q) => [q[1], q[3]]), x = Math.min(...xs) - r, y = Math.min(...ys) - r;
  return [Math.round(x), Math.round(y), Math.round(Math.max(...xs) + r - x), Math.round(Math.max(...ys) + r - y)];
}
