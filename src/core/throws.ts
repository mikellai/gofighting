import { resetWind } from './wind';
import { STAGE_MARGIN, STAGE_W } from '../data/constants';
import { hurtRects } from './boxes';
import { turnCharge } from './charge';
import * as G from './grapple.mjs';
import type { Grapple, GrappleActor, GrappleOverride } from './grapple.mjs';
import type { FighterState, MatchState, SimEvent } from './types';

/**
 * 摔技與戰鬥狀態機的接線。攻方角色決定用哪一套摔技；時序、距離與位置由 grapple.mjs 決定，傷害由 sim.ts 結算。
 * 狀態：grab 伸手或抓空（仍可被打）；throw／thrown 抓住之後的攻方與守方（雙方都打不到）；摔落後守方回到 down／wakeup。
 * throwPose 有值時，該角色的位置與姿勢由配對管理，不走一般動作、重力與推擠。
 */
const held = (g: Grapple): boolean => g.phase !== 'start' && g.phase !== 'miss';

function actor(f: FighterState, id: 0 | 1): GrappleActor {
  return {
    character: f.char, id, x: f.x, hp: f.hp, facing: f.facing,
    // 起跳的 4 步已算離地，看到對手伸手再跳也躲得掉
    grounded: f.y === 0 && f.state !== 'prejump' && f.state !== 'airhit',
    invulnerable: hurtRects(f).length === 0, throwImmune: f.throwGuard > 0,
    stunned: f.state === 'hitstun' || f.state === 'blockstun', down: f.state === 'down' || f.state === 'wakeup' || f.state === 'ko',
    locked: f.state === 'throw' || f.state === 'thrown',
  };
}
const enter = (f: FighterState, st: FighterState['state']): void => { f.state = st; f.t = 0; };
/** 清掉原本的動作、移動與推力 */
function seize(f: FighterState): void {
  f.move = null; f.moveT = 0; f.cancelTicks = 0; f.segHit = 0; f.buffer = null;
  f.vx = f.vy = 0; f.y = 0; f.knockTicks = 0; f.stun = 0; f.crouching = false; f.guarding = false;
}
function put(f: FighterState, o: GrappleOverride): void {
  f.x = o.x; f.y = o.lift > 0 ? -o.lift : 0; f.throwPose = o.frame;
  if (f.facing !== o.face) { f.facing = o.face; f.hist.length = 0; f.tapDir = 5; f.tapAge = 99; turnCharge(f); }
}

/** 開始伸手；不允許時回傳 false，由呼叫端改出普通技 */
export function startThrow(s: MatchState, who: 0 | 1, back: boolean, ev: SimEvent[]): boolean {
  const f = s.f[who], g = G.begin(actor(f, who), actor(s.f[1 - who], (1 - who) as 0 | 1), back, STAGE_MARGIN, STAGE_W - STAGE_MARGIN);
  if (!g) return false;
  seize(f); enter(f, 'grab'); f.throwPose = 'punch-load'; s.grips[who] = g;
  ev.push({ type: 'throwStart', who, back });
  return true;
}

/** 推進雙方的配對。每步只呼叫一次；slam 在摔落那一步結算傷害。 */
export function runThrows(s: MatchState, ev: SimEvent[], slam: (who: 0 | 1, damage: number, x: number, back: boolean) => void): void {
  const [p, q] = s.grips;
  // 同一步出手者互抓視為拆摔
  const clash = !!p && !!q && p.phase === 'start' && q.phase === 'start' && p.t === q.t;
  const guard: [number, number] = [0, 0];
  for (const i of [0, 1] as const) {
    const g = s.grips[i], j = (1 - i) as 0 | 1, a = s.f[i], b = s.f[j];
    if (!g) continue;
    // 伸手或抓空途中被打到
    if (!held(g) && a.state !== 'grab') { s.grips[i] = null; continue; }
    const was = g.phase, r = G.step(g, actor(a, i), actor(b, j), { tech: b.techPress || (clash && i === 0) });
    if (r.event === 'grab' || (r.event === 'tech' && was === 'start')) { seize(a); seize(b); resetWind(b); enter(a, 'throw'); enter(b, 'thrown'); s.grips[j] = null; }
    if (r.done) { s.grips[i] = null; release(a, b, was !== 'start' && was !== 'miss'); if (was === 'down') guard[j] = G.rules.protection; continue; }
    if (g.phase === 'miss' && was === 'start') ev.push({ type: 'throwMiss', who: i });
    if (r.a) put(a, r.a); else if (a.state === 'throw') { a.throwPose = null; enter(a, 'idle'); }
    if (r.b) put(b, r.b);
    const x = (a.x + b.x) / 2;
    if (r.event === 'grab') ev.push({ type: 'grab', who: i, x });
    else if (r.event === 'tech') ev.push({ type: 'tech', who: j, x });
    else if (r.event === 'slam') { enter(b, 'down'); slam(i, r.damage!, r.at!, g.back); }
    if (g.phase === 'down' && b.state === 'down' && g.t > G.rules.down) enter(b, 'wakeup');
    if (r.protection) guard[j] = r.protection;
  }
  // 防抓從下一步開始倒數；起身完成那一步重設，可行動後才有完整的步數
  s.f.forEach((f, i) => { f.throwGuard = guard[i] || Math.max(0, f.throwGuard - 1); f.techPress = false; });
}

function release(a: FighterState, b: FighterState, both: boolean): void {
  if (a.state === 'grab' || a.state === 'throw') { a.throwPose = null; enter(a, 'idle'); }
  if (!both || !b.throwPose) return;
  b.throwPose = null;
  // 訓練中血量歸零時維持倒地，之後依一般流程起身
  if (b.hp <= 0) b.t = Math.max(b.t, LYING); else enter(b, 'idle');
}
/** 倒地動畫已經躺平的步數，避免接手時重播落地 */
const LYING = 20;

/** 回合結束、重置時解除所有鎖定；空中的守方改為自然落下，已倒地者維持躺平 */
export function dropThrows(s: MatchState): void {
  s.grips = [null, null];
  for (const f of s.f) {
    if (!f.throwPose) continue;
    f.throwPose = null;
    if (f.state === 'down' || f.state === 'wakeup') { if (f.hp <= 0) { enter(f, 'ko'); f.t = 1000; } else if (f.state === 'down') f.t = Math.max(f.t, LYING); }
    else if (f.y < 0) { enter(f, 'airhit'); f.vx = f.vy = 0; }
    else if (f.state === 'throw') { enter(f, 'land'); f.landLag = 8; }
    else enter(f, 'idle');
  }
}
