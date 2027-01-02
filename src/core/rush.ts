import { STAGE_MARGIN, STAGE_W } from '../data/constants';
import { moveOf } from '../data/moves';
import type { FighterState, MatchState, RushKey, RushSpec } from './types';

/**
 * 命中後鎖定雙方的連打演出（天雷極限拳）。攻方維持 attack，守方為 thrown，位置與姿勢都由 track 指定。
 * 任何一方離開這個狀態（KO、時間到、重置）就立刻解除，不會留下鎖定。
 */
const MIN = STAGE_MARGIN, MAX = STAGE_W - STAGE_MARGIN;
export const rushOf = (f: FighterState): RushSpec | undefined => (f.state === 'attack' && f.move ? moveOf(f.char, f.move).rush : undefined);
/** 目前的關鍵格，以及兩格之間的位置 */
export function rushAt(r: RushSpec, t: number): { key: RushKey; lift: number; gap: number; foeLift: number } {
  let i = r.track.length - 1; while (i > 0 && r.track[i][0] > t) i--;
  const k = r.track[i], n = r.track[Math.min(i + 1, r.track.length - 1)], u = n[0] > k[0] ? Math.min(1, (t - k[0]) / (n[0] - k[0])) : 0, mix = (a: number, b: number): number => a + (b - a) * u;
  return { key: k, lift: mix(k[2], n[2]), gap: mix(k[4], n[4]), foeLift: mix(k[5], n[5]) };
}

/** 攻方正在地面連打時，守方目前承受的是第幾記命中（0 為鎖定前的首擊）；挑空之後或不在演出中為 −1。只供畫面選擇受擊姿勢 */
export function groundHits(a: FighterState): number {
  const r = rushOf(a);
  return r && rushAt(r, a.moveT).key[3] === 'recoil' ? r.beats.filter((t) => t <= a.moveT).length : -1;
}

export function runRush(s: MatchState, hit: (who: 0 | 1, move: string, index: number) => void): void {
  for (const who of [0, 1] as const) {
    const a = s.f[who], d = s.f[1 - who], r = rushOf(a);
    if (!r) {
      // 攻方已不在演出中：放開沒有摔技配對的守方
      if (d.state === 'thrown' && !s.grips[who] && !s.grips[1 - who]) free(d);
      continue;
    }
    const at = rushAt(r, a.moveT), q = { ...at };
    if (d.state !== 'thrown') continue;
    // 由遠處拉到面前：距離與高度都從鎖定那一刻開始遞減，不會瞬間移動
    if (r.reel && a.haul) { const k = Math.max(0, 1 - a.moveT / r.reel), e = k * k * (3 - 2 * k); q.gap += (a.haul.gap - q.gap) * e; q.foeLift += (a.haul.lift - q.foeLift) * e; if (!k) delete a.haul; }
    const h = r.sink ? (a.sonic?.base ?? a.lockY ?? 0) * Math.max(0, 1 - Math.max(0, a.moveT - r.sink.from) / (r.sink.to - r.sink.from)) : 0;
    a.y = q.lift + h > 0 ? -q.lift - h : 0;
    const over = r.cross && a.moveT >= r.cross.from;
    if (over) pass(a, d, r.cross!);
    else { const want = a.x + q.gap * a.facing; d.x = Math.max(MIN, Math.min(MAX, want)); if (d.x !== want) a.x = Math.max(MIN, Math.min(MAX, d.x - q.gap * a.facing)); d.facing = a.facing === 1 ? -1 : 1; } const fh = q.foeLift + (r.sink?.own ? 0 : h); d.y = fh > 0 ? -fh : 0; d.throwPose = q.key[3];
    const i = r.beats.indexOf(a.moveT);
    if (i < 0) continue;
    if (i === r.beats.length - 1 && r.blast) { d.throwPose = null; d.state = 'airhit'; d.t = 0; d.y = Math.min(d.y, -0.01); d.vx = r.blast[0] * a.facing; d.vy = r.blast[1]; d.juggle = 0; d.juggleBy = 0; d.crouching = false; }
    else if (i === r.beats.length - 1) { d.throwPose = null; d.state = 'down'; d.t = 0; d.y = 0; d.vx = d.vy = 0; d.crouching = false; }
    hit(who, a.move!, i);
  }
}
/** 穿越：守方留在原地，攻方由他身旁掠過。對面沒有站的空間就留在原側，不會把人擠出場外 */
function pass(a: FighterState, d: FighterState, c: NonNullable<RushSpec['cross']>): void {
  const to = d.x + c.past * a.facing;
  if (to < MIN || to > MAX) return;
  if (a.moveT === c.from) a.crossX = a.x;
  const from = a.crossX ?? a.x;
  a.x = from + (to - from) * Math.min(1, (a.moveT - c.from) / (c.to - c.from));
  if (a.moveT >= c.to) delete a.crossX;
}
/** 守方已不在演出中（KO、時間到）：攻方落回地面並直接收招 */
export function settle(a: FighterState, r: RushSpec): void { a.y = Math.min(0, a.y + 6); a.moveT = Math.max(a.moveT, r.free); }
/** 解除鎖定；懸空者自然落下 */
export function free(f: FighterState): void {
  f.throwPose = null; f.t = 0; f.vx = 0; f.vy = 0;
  f.state = f.y < 0 ? 'airhit' : 'idle';
}
