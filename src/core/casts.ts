import { moveOf } from '../data/moves';
import { intersection, overlaps } from './geometry';
import * as S from './supers.mjs';
import type { SuperEvent, SuperId, SuperTarget } from './supers.mjs';
import type { Cast, MatchState, MoveDef, SimEvent, WorldRect } from './types';

/** 五位角色的範圍型超必殺：攻擊範圍固定在出招原點，與本體動作分開推進；傷害結算統一在 sim.ts。 */
const FADE = 32;
export const superSkill = (id: SuperId): S.SuperSkill => S.moves[id];
export const castBoxes = (c: Cast): (WorldRect & { i: number })[] => S.boxes(c, c.t);
/** 最後一段打完後的步數，供特效收尾 */
const endOf = (c: Cast): number => { const m = S.moves[c.id]; return m.start + m.beats[m.beats.length - 1] + FADE; };

export function beginCast(s: MatchState, who: 0 | 1, m: MoveDef): void {
  const f = s.f[who];
  if (m.area) s.casts.push({ ...S.cast(m.area, who, f.x, 0, f.facing), move: m.id, t: 0, attackId: f.attackId, base: -1 });
}

export interface CastHit { event: SuperEvent; cast: Cast; x: number; y: number }
/** 全部攻擊範圍推進到目前步。先算完雙方，再由呼叫端一起結算。 */
export function runCasts(s: MatchState, target: (c: Cast, m: MoveDef) => SuperTarget, ev: SimEvent[]): CastHit[] {
  const out: CastHit[] = [];
  s.casts = s.casts.filter((c) => c.t < endOf(c));
  for (const c of s.casts) {
    const m = S.moves[c.id], beat = m.beats.indexOf(c.t - m.start);
    if (beat >= 0) ev.push({ type: 'beat', who: c.owner, char: c.id, index: beat, x: c.x, dir: c.dir });
    const foe = target(c, moveOf(c.id, c.move)), event = S.step(c, c.t, foe);
    if (!event) continue;
    // 接觸點取與受擊框交疊最大的一塊
    let best = { x: s.f[foe.id].x, y: -90, area: 0 };
    for (const b of castBoxes(c)) if (b.i === event.index) for (const h of foe.boxes) if (overlaps(b, h)) { const i = intersection(b, h), area = i.w * i.h; if (area > best.area) best = { x: i.x + i.w / 2, y: i.y + i.h / 2, area }; }
    out.push({ event, cast: c, x: best.x, y: best.y });
  }
  return out;
}
/** 起效前被打斷的一律取消；已經打出去的不受影響 */
export function dropInterrupted(s: MatchState): void {
  s.casts = s.casts.filter((c) => { const f = s.f[c.owner]; return c.t >= S.moves[c.id].start || (f.state === 'attack' && f.attackId === c.attackId); });
}
/** 尚未打完，且站在 x 的對手位於攻擊方向的有效距離內 */
export function threatens(c: Cast, x: number, margin = 40): boolean {
  const m = S.moves[c.id], d = (x - c.x) * c.dir;
  return c.t <= m.start + m.beats[m.beats.length - 1] + 3 && d > -20 && d < m.range + margin;
}
