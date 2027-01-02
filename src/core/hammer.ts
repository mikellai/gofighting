import { CHARS, moveOf } from '../data/moves';
import { rushOf } from './rush';
import type { ChainTrack, FighterState, HammerState, Link, MatchState, MoveDef, SimEvent, WeaponDef } from './types';

/**
 * 鎖鏈戰鎚。每位主人各有一份狀態，都在自己的 FighterState.hammer；判定、除錯與畫面讀同一組座標。
 * 鎚頭離手與否只由目前那一格的軌跡決定：軌跡為 null 時鎚頭畫在人物圖上，就不會有第二顆。
 * 出招方向在出招時鎖定；受擊、被投、相殺、倒地時攻擊動作消失，鎚頭立刻失去判定並改為收回，收回前不能再出兵器招。
 */
export const newHammer = (): HammerState => ({ mode: 'held', x: 0, y: 0, px: 0, py: 0, sx: 0, sy: 0, t: 0 });
/** 被打斷後收回的步數；離手中心這麼近時視為已經握住 */
export const RECALL = 14;
const NEAR = 96;
/** 握在手中，可以出兵器招 */
export const hammerReady = (f: FighterState): boolean => !f.hammer || f.hammer.mode !== 'back';

interface Key { at: number; link: Link | null }
const KEYS = new WeakMap<MoveDef, { keys: Key[]; scale: number }>();
/** 各格落在招式的哪一步，以及把軌跡縮放到指定距離的倍率 */
function keysOf(m: MoveDef, t: ChainTrack): { keys: Key[]; scale: number } {
  let q = KEYS.get(m); if (q) return q;
  const keys: Key[] = []; let base = 0;
  for (const [l, len] of [[t.s, m.startup], [t.a, m.active], [t.r, m.recovery]] as const) { l.forEach((link, i) => keys.push({ at: base + ((i + 0.5) * len) / l.length, link })); base += len; }
  const far = t.a.reduce<Link | null>((p, c) => (c && (!p || c[0] > p[0]) ? c : p), null)!;
  q = { keys, scale: (m.chain!.reach - far[2]) / (far[0] - far[2]) };
  KEYS.set(m, q); return q;
}
/** 這一步的鎖鏈（腳底為原點、面向右）；鎚頭還在手中時為 null。相鄰兩格之間連續移動 */
export function linkOf(w: WeaponDef | undefined, m: MoveDef, moveT: number, stretch = 1): Link | null {
  const q = m.chain, t = q && w?.chains?.[q.track]; if (!q || !t) return null;
  const { keys, scale } = keysOf(m, t), k = moveT - 0.5; let i = 0; while (i < keys.length - 1 && keys[i + 1].at <= k) i++;
  const a = keys[i].link; if (!a) return null;
  const n = keys[i + 1]?.link ?? a, u = keys[i + 1] && k > keys[i].at ? Math.min(1, (k - keys[i].at) / (keys[i + 1].at - keys[i].at)) : 0, v = a.map((p, j) => p + (n[j] - p) * u);
  // 起手頭幾步由手中甩出，不會一離手就在遠處
  const grow = scale * stretch * Math.min(1, moveT / 5), x = Math.min(v[2] + (v[0] - v[2]) * grow, q.reach * stretch); let y = v[3] + (v[1] - v[3]) * Math.min(1, grow);
  if (q.level !== undefined) { const e = Math.max(0, Math.min(1, ((x - v[2]) / (q.reach - v[2])) * 2.4)); y += (q.level - y) * e; }
  return [x, y, v[2], v[3], v[2] + (v[4] - v[2]) * grow, v[3] + (v[5] - v[3]) * Math.min(1, grow) + (y - v[1]) * 0.5];
}

/** 鎖定演出中鎚頭纏在對手腰間的高度 */
const WAIST = -72;
/** 目前的鎖鏈（世界座標）；沒有離手時為 null */
export function chainNow(f: FighterState, foe: FighterState): { hx: number; hy: number; sx: number; sy: number; cx: number; cy: number } | null {
  if (f.state !== 'attack' || !f.move) return null;
  const m = moveOf(f.char, f.move), d = f.facing, r = rushOf(f);
  if (r) {
    const t = CHARS[f.char].weapon?.chains?.[m.id], l = t?.r[r.track.reduce((c, k) => (k[0] <= f.moveT ? k[1] : c), 0)]; if (!l) return null;
    const sx = f.x + l[2] * d, sy = f.y + l[3], hx = foe.x - 8 * d, hy = foe.y + WAIST; return { hx, hy, sx, sy, cx: (sx + hx) / 2, cy: (sy + hy) / 2 + 14 };
  }
  const l = linkOf(CHARS[f.char].weapon, m, f.moveT, f.power && m.chain ? CHARS[f.char].surge?.chain ?? 1 : 1);
  return l && { hx: f.x + l[0] * d, hy: f.y + l[1], sx: f.x + l[2] * d, sy: f.y + l[3], cx: f.x + l[4] * d, cy: f.y + l[5] };
}

/** 鎖鏈招已經結束。動作正常收完時鎚頭已回到手邊；其餘都是被打斷，鎚頭改為收回 */
function letGo(f: FighterState, who: 0 | 1, ev: SimEvent[]): void {
  const h = f.hammer!, far = Math.hypot(h.x - f.x, h.y - f.y + 90) > NEAR && !rushOf(f); h.mode = far ? 'back' : 'held'; h.t = 0; h.px = h.x; h.py = h.y;
  if (far) ev.push({ type: 'chain', who, on: 'recall', x: h.x, y: h.y });
}
/** 判定之後：這一步被打斷的人立刻失去鎚頭，打擊停頓期間就不會還停在半空 */
export function cutHammers(s: MatchState, ev: SimEvent[]): void { s.f.forEach((f, i) => { if (f.hammer?.mode === 'out' && !chainNow(f, s.f[1 - i])) letGo(f, i as 0 | 1, ev); }); }

/** 雙方移動之後、判定之前推進一步 */
export function moveHammers(s: MatchState, ev: SimEvent[]): void {
  for (const who of [0, 1] as const) {
    const f = s.f[who], h = f.hammer; if (!h) continue;
    const c = chainNow(f, s.f[1 - who]); h.t++;
    if (c) {
      const on = h.mode === 'out'; if (!on) { h.mode = 'out'; h.t = 0; }
      h.px = on ? h.x : c.hx; h.py = on ? h.y : c.hy; h.x = c.hx; h.y = c.hy; h.sx = c.sx; h.sy = c.sy; continue;
    }
    if (h.mode === 'out') letGo(f, who, ev);
    if (h.mode === 'back' && h.t >= RECALL) { h.mode = 'held'; h.t = 0; }
  }
}
