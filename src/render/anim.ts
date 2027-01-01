import { moveOf } from '../data/moves';
import { JUMP_VY } from '../data/constants';
import type { GrapplePose } from '../core/grapple.mjs';
import { groundHits, rushAt, rushOf } from '../core/rush';
import type { FighterState } from '../core/types';
import type { AnimDef, FighterManifest } from '../services/assets';

/** 依經過步數查表；循環動畫取餘數，否則停在最後一格。 */
export function frameAt(a: AnimDef, t: number): number {
  let total = 0;
  for (const f of a.frames) total += f.ticks;
  let k = a.loop ? t % total : Math.min(t, total - 1);
  for (let i = 0; i < a.frames.length; i++) { if (k < a.frames[i].ticks) return i; k -= a.frames[i].ticks; }
  return a.frames.length - 1;
}

/** 攻擊動畫：影格數與出招時間分開，以招式資料的三階段長度對應影格。 */
export function attackFrame(a: AnimDef, startup: number, active: number, recovery: number, t: number): number {
  if (a.exact) return frameAt(a, Math.max(0, t - 1));
  const phase = t <= startup ? 's' : t <= startup + active ? 'a' : 'r';
  const idx = a.frames.flatMap((f, i) => (f.phase === phase ? [i] : []));
  if (idx.length === 0) return Math.min(a.frames.length - 1, 0);
  const [base, len] = phase === 's' ? [0, startup] : phase === 'a' ? [startup, active] : [startup + active, recovery];
  const k = Math.min(idx.length - 1, Math.floor(((t - base - 1) * idx.length) / Math.max(1, len)));
  return idx[Math.max(0, k)];
}

/** 已在蹲姿的動作；由這些動作回到蹲姿時不再播放「正在蹲下」 */
export const isLow = (anim: string): boolean => /^(2|crouch$|crouchGuard|hitCrouch)/.test(anim);

/** 自製素材沒有摔技姿勢時的替代動作 */
const THROW_ALT: Partial<Record<GrapplePose, string>> = { 'throw-0': 'guard', 'throw-1': 'crouch', 'throw-2': 'crouch', 'throw-3': 'guard', 'throw-4': '5HP', 'throw-5': 'crouch', recoil: 'hitHigh', fall: 'airhit', 'mid-07': 'airhit', 'mid-08': 'airhit', down: 'down', crouch: 'crouch', 'mid-04': 'crouch', 'mid-05': 'crouch' };

/** 由核心狀態決定動畫與影格，純查表，不影響模擬。 */
export function poseOf(f: FighterState, m: FighterManifest, clock: number, stopped = false, freeze = 0, foe?: FighterState): { anim: string; index: number } {
  const A = m.anims;
  const at = (n: string, t: number): { anim: string; index: number } => {
    const k = A[n] ? n : 'idle';
    return { anim: k, index: frameAt(A[k], t) };
  };
  // 依硬直總長平均分配影格；自製素材缺少該動作時退回替代動作
  const spread = (n: string, alt: string): { anim: string; index: number } => {
    const a = A[n];
    if (!a) return at(alt, f.t);
    return { anim: n, index: Math.min(a.frames.length - 1, Math.floor((f.t / Math.max(1, f.t + f.stun)) * a.frames.length)) };
  };
  // 連打的每一記命中換一張受擊圖；進度直接由攻方的命中步推得，雙方各自獨立，暫停時一起停住
  if (foe && A['combo-hit'] && f.state === 'thrown' && f.throwPose === 'recoil') { const n = groundHits(foe); if (n >= 0) return { anim: 'combo-hit', index: n % A['combo-hit'].frames.length }; }
  // 沒有專屬連打圖的對手：輪流用頭部、腹部與蹲姿受擊圖，不會全程停在同一張
  if (foe && f.state === 'thrown' && f.throwPose === 'recoil' && rushOf(foe)?.vary) { const n = groundHits(foe), id = n < 1 ? '' : ['hitLow', 'hitHigh', 'hitCrouch'][(n - 1) % 3]; if (A[id]) return { anim: id, index: Math.floor((A[id].frames.length - 1) / 2) }; }
  if (f.throwPose) { const n = f.throwPose.startsWith('throw-') ? f.throwPose : `throw-${f.throwPose}`; return A[n] ? { anim: n, index: 0 } : at(THROW_ALT[f.throwPose] ?? 'guard', 99); }
  switch (f.state) {
    case 'attack': {
      const mv = moveOf(f.char, f.move!);
      const key = A[mv.id] ? mv.id : mv.anim ?? mv.id, a = A[key];
      // 缺圖時普通技退回同姿勢的輕攻擊，指令技退回架勢，仍可看出正在出招
      if (!a) return at(mv.kind === 'normal' && A[mv.id.replace(/[MH]/, 'L')] ? mv.id.replace(/[MH]/, 'L') : A.guard ? 'guard' : 'idle', mv.kind === 'normal' ? f.moveT : clock);
      // 反彈、碰撞：長度依當下情況而定，整組影格平均分配
      if (mv.react && f.span) return { anim: key, index: Math.min(a.frames.length - 1, Math.floor(((f.moveT - 1) * a.frames.length) / f.span)) };
      if (mv.rush) return { anim: key, index: Math.min(a.frames.length - 1, rushAt(mv.rush, f.moveT).key[1]) };
      if (a.wind && mv.freeze && f.moveT <= mv.startup) {
        const n = a.frames.filter((x) => x.phase === 's').length, t = mv.freeze.ticks - (f.moveT === 1 ? Math.min(freeze, mv.freeze.ticks) : 0) + f.moveT - 1;
        return { anim: key, index: Math.min(n - 1, Math.floor((t * n) / (mv.freeze.ticks + mv.startup))) };
      }
      // 融合動作：以收招剩下的步數播完整組
      if (mv.resume && f.sonic) { const n = a.frames.length, all = mv.startup + mv.active + mv.recovery; return { anim: key, index: Math.max(0, Math.min(n - 1, Math.floor(((f.moveT - f.sonic.fuseT) * n) / Math.max(1, all + 1 - f.sonic.fuseT)))) }; }
      const i = attackFrame(a, mv.startup, mv.active, mv.recovery, f.moveT);
      // 打擊停頓時跳過拖影格，停在乾淨的命中姿勢
      return { anim: key, index: stopped && !a.exact && a.frames[i].phase === 'a' && a.frames[i + 1]?.phase === 'a' ? i + 1 : i };
    }
    case 'walkF': return at('walkF', f.t);
    case 'walkB': return f.guarding ? at('guard', f.t) : at('walkB', f.t);
    case 'crouch': return f.guarding ? at('crouchGuard', f.t) : f.t < 3 ? at('crouchIn', f.t) : at('crouch', f.t);
    case 'prejump': return at('prejump', f.t);
    case 'air': {
      // 蹬牆：貼牆與蹬出的九格播完後，回到一般跳躍姿勢
      if (f.wallT > 0 && A.wall && f.wallT <= A.wall.frames.reduce((k, q) => k + q.ticks, 0)) return at('wall', f.wallT - 1);
      const n = A.jump.frames.length;
      const k = (f.vy - JUMP_VY) / (-2 * JUMP_VY);
      return { anim: 'jump', index: Math.max(0, Math.min(n - 1, Math.floor(k * n))) };
    }
    case 'land': return at('land', f.t);
    case 'dash': return at('dash', f.t - 1);
    case 'backdash': return at('backdash', f.t - 1);
    case 'blockstun': return spread(f.crouching ? 'crouchGuardHit' : 'guardHit', f.crouching ? 'crouchGuard' : 'guard');
    case 'hitstun': return spread(f.crouching ? 'hitCrouch' : f.hitLow ? 'hitLow' : 'hitHigh', 'idle');
    case 'airhit': {
      // 依上升到落下的速度平均取格，起飛速度不同時也能走完整段
      const n = A.airhit.frames.length;
      return { anim: 'airhit', index: Math.max(0, Math.min(n - 1, Math.floor(((f.vy + 3.6) / 7.2) * n))) };
    }
    case 'down': return at('down', f.t);
    case 'ko': return at('down', f.t);
    case 'wakeup': return at('wakeup', f.t);
    case 'win': return at('win', f.t);
    default: return at('idle', clock);
  }
}
