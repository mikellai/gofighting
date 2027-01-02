import { moveOf } from '../data/moves';
import { hurtRects } from './boxes';
import type { FighterState, MatchState, SimEvent } from './types';

/** 空中摔：只在雙方都離地、對手可以被抓且夠近時成立。抓住後由 rush 的鎖定演出帶到地面，傷害在落地那一步結算 */
const free = (d: FighterState): boolean => d.y < 0 && (d.state === 'air' || d.state === 'attack') && d.throwGuard <= 0 && !d.throwPose && hurtRects(d).length > 0;
/** 由空中抓地面的對手：受擊、防禦硬直、起跳、倒地與防抓期間都抓不到 */
const stood = (d: FighterState): boolean => d.y === 0 && ['idle', 'walkF', 'walkB', 'crouch', 'attack', 'land', 'dash', 'backdash'].includes(d.state) && d.throwGuard <= 0 && !d.throwPose && hurtRects(d).length > 0;
function reaches(a: FighterState, d: FighterState): string | null {
  const m = a.state === 'attack' && a.move ? moveOf(a.char, a.move) : null, g = m?.airGrab; if (!m || !g || a.segHit || (a.y >= 0) !== !!g.stand) return null;
  const k = a.moveT - m.startup, dx = (d.x - a.x) * a.facing;
  return k >= 1 && k <= m.active && dx > -12 && dx <= g.reach && Math.abs(d.y - a.y) <= g.height && (g.ground || g.stand ? stood(d) : free(d)) ? g.hold : null;
}
export function runAirThrows(s: MatchState, ev: SimEvent[], lock: (who: 0 | 1, move: string) => void): void {
  const [a, b] = s.f, p = reaches(a, b), q = reaches(b, a);
  if (!p && !q) return;
  // 同一步互抓：各自彈開，不分先後
  if (p && q) { for (const f of s.f) { if (f.y >= 0) { f.state = 'hitstun'; f.t = 0; f.stun = 14; f.move = null; f.moveT = 0; f.vx = 0; f.hitLow = f.crouching = false; f.knock = -3 * f.facing; f.knockTicks = 6; continue; } f.state = 'air'; f.t = 0; f.move = null; f.moveT = 0; f.airActed = true; f.vx = -2 * f.facing; f.vy = -1.5; } ev.push({ type: 'tech', who: 0, x: (a.x + b.x) / 2 }); return; }
  const who = p ? 0 : 1; ev.push({ type: 'grab', who, x: (a.x + b.x) / 2 }); lock(who, (p ?? q)!);
}
