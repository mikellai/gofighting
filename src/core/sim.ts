import * as C from '../data/constants';
import { cancelsOf, CHARS, maxHp, moveOf, totalTicks } from '../data/moves';
import { buttonBit, matchMotion, pushHistory, toDir } from '../input/command';
import type { ShotEvent } from './chi.mjs';
import { beginCast, dropInterrupted, runCasts, threatens, type CastHit } from './casts';
import { dropThrows, runThrows, startThrow } from './throws';
import { advanceShots, canFire, canReflect, fire, reflect } from './projectiles';
import { activeSegment, hitBox, hurtBoxes, invulnerable, isAirborne, pushBox } from './boxes';
import { intersection, overlaps } from './geometry';
import {
  ATTACK_BUTTONS, Btn,
  type AttackButton, type CharId, type Projectile, type FighterState, type FighterStateName, type InputMask,
  type AreaTag, type ShotTag, type MatchConfig, type MatchState, type MoveDef, type RoundResult, type SimEvent,
} from './types';

const ATTACK_MASK = Btn.LP | Btn.HP | Btn.LK | Btn.HK;

export function createFighter(char: CharId, x: number, facing: 1 | -1, meter = 0): FighterState {
  return {
    char, x, y: 0, vx: 0, vy: 0, facing, hp: maxHp(char), meter,
    state: 'idle', t: 0, stun: 0, landLag: 0, crouching: false, hitLow: false,
    knock: 0, knockTicks: 0, jumpDir: 0, airActed: false,
    move: null, moveT: 0, attackId: 0, emitted: false, charge: 0, chainBase: -1, segHit: 0, cancelTicks: 0, juggleBy: 0,
    prevMask: 0, hist: [], buffer: null, tapDir: 5, tapAge: 99, guarding: false,
    chord: [99, 99], techPress: false, throwGuard: 0, throwPose: null,
    comboHits: 0, comboDamage: 0, lastDamage: 0, maxCombo: 0,
  };
}

export function createMatch(cfg: MatchConfig): MatchState {
  const meter = cfg.training ? C.MAX_METER : 0;
  return {
    cfg, tick: 0, phase: cfg.training ? 'fight' : 'intro', phaseT: 0, round: 1, wins: [0, 0],
    timer: C.ROUND_TICKS, hitstop: 0, nextAttackId: 1, result: null, resultBy: null, winner: null,
    f: [createFighter(cfg.p1, C.START_X[0], 1, meter), createFighter(cfg.p2, C.START_X[1], -1, meter)],
    shots: [], casts: [], freeze: 0, grips: [null, null],
  };
}

/** 重置站位、生命、能量與輸入；保留局數與最高連擊。 */
export function resetRound(s: MatchState): void {
  const meter = s.cfg.training ? C.MAX_METER : 0;
  const max = [s.f[0].maxCombo, s.f[1].maxCombo];
  s.f = [createFighter(s.cfg.p1, C.START_X[0], 1, meter), createFighter(s.cfg.p2, C.START_X[1], -1, meter)];
  s.shots = []; s.casts = []; s.freeze = 0; s.grips = [null, null];
  s.f[0].maxCombo = max[0]; s.f[1].maxCombo = max[1];
  s.phase = s.cfg.training ? 'fight' : 'intro';
  s.phaseT = 0; s.timer = C.ROUND_TICKS; s.hitstop = 0; s.result = null; s.resultBy = null;
}

const setState = (f: FighterState, st: FighterStateName): void => { f.state = st; f.t = 0; };
const isNeutral = (f: FighterState): boolean =>
  f.state === 'idle' || f.state === 'walkF' || f.state === 'walkB' || f.state === 'crouch';
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

export function clearInput(f: FighterState): void {
  f.hist.length = 0; f.buffer = null; f.tapDir = 5; f.tapAge = 99;
}

/** 輕拳與輕腳都在 CHORD_TICKS 步內按下時回傳 true；只認按下瞬間，按住不會連發。 */
function trackChord(f: FighterState, pressed: InputMask): boolean {
  const c = f.chord;
  c[0] = pressed & Btn.LP ? 0 : Math.min(99, c[0] + 1);
  c[1] = pressed & Btn.LK ? 0 : Math.min(99, c[1] + 1);
  if (c[0] > C.CHORD_TICKS || c[1] > C.CHORD_TICKS) return false;
  c[0] = c[1] = 99;
  return true;
}

/** 記錄輸入、偵測指令並放入預輸入緩衝。打擊停頓中也會執行。 */
function readInput(f: FighterState, mask: InputMask): void {
  const dir = toDir(mask, f.facing);
  const pressed = mask & ~f.prevMask & ATTACK_MASK;
  f.prevMask = mask;
  pushHistory(f.hist, { dir, pressed });
  const both = trackChord(f, pressed);
  if (both) f.techPress = true;
  if (!pressed) return;
  const def = CHARS[f.char];
  let best: { super?: string; special?: string; button: AttackButton } | null = null;
  const rank = (b: { super?: string; special?: string }): number => (b.super ? 2 : 0) + (b.special ? 1 : 0);
  for (const b of ATTACK_BUTTONS) {
    if (!(pressed & buttonBit(b))) continue;
    const sup = def.supers.find((c) => c.button === b && matchMotion(f.hist, c.motion, C.SUPER_WINDOW));
    const spc = def.specials.find((c) => c.button === b && matchMotion(f.hist, c.motion, C.SPECIAL_WINDOW));
    const cand = { super: sup?.move, special: spc?.move, button: b };
    // 同時按下多鍵時：指令優先，其次重攻擊
    if (!best || rank(cand) > rank(best) || (rank(cand) === rank(best) && b[0] === 'H')) best = cand;
  }
  if (!best) return;
  const old = f.buffer;
  if (old && rank(old) > rank(best) && old.ttl > 0) return;
  f.buffer = { ...best, ttl: C.BUFFER_TICKS, crouch: dir <= 3, grab: both && !rank(best) ? (dir % 3 === 1 ? 'back' : 'front') : undefined };
}

function startMove(s: MatchState, who: 0 | 1, id: string, ev: SimEvent[]): void {
  const f = s.f[who];
  const m = moveOf(f.char, id);
  setState(f, 'attack');
  f.move = id; f.moveT = 1; f.segHit = 0; f.cancelTicks = 0; f.emitted = false; f.charge = 0; f.chainBase = -1;
  f.attackId = s.nextAttackId++;
  f.buffer = null;
  if (m.kind === 'super') { f.meter = Math.max(0, f.meter - C.MAX_METER); f.hist.length = 0; }
  else if (m.kind !== 'normal') f.hist.length = 0;
  if (m.stance !== 'air') f.vx = 0;
  if (m.stance === 'air') f.airActed = true;
  beginCast(s, who, m);
  if (m.freeze?.at === 0) s.freeze = Math.max(s.freeze, m.freeze.ticks);
  ev.push({ type: 'moveStart', who, move: id, kind: m.kind });
}

/** 依目前狀態挑出緩衝中可執行的招式。 */
function pickMove(s: MatchState, who: 0 | 1, stance: 'ground' | 'air'): string | null {
  const f = s.f[who];
  const b = f.buffer;
  if (!b) return null;
  const def = CHARS[f.char];
  if (stance === 'air') return f.airActed ? null : def.normals.air[b.button];
  // 自己的同種飛行物還在場上時不能再發射，依序改出一般必殺或同鍵普通技
  const ok = (id: string): boolean => canFire(s, who, moveOf(f.char, id));
  if (b.super && f.meter >= C.MAX_METER && ok(b.super)) return b.super;
  if (b.special && ok(b.special)) return b.special;
  return def.normals[b.crouch ? 'crouch' : 'stand'][b.button];
}

function tryCancel(s: MatchState, who: 0 | 1, ev: SimEvent[]): boolean {
  const f = s.f[who];
  if (f.cancelTicks <= 0 || !f.move || !f.buffer) return false;
  const rule = cancelsOf(f.char)[f.move];
  const next = pickMove(s, who, 'ground');
  if (!rule || !next) return false;
  const kind = moveOf(f.char, next).kind;
  if (kind === 'normal' ? !rule.normals.includes(next) : !rule.specials) return false;
  startMove(s, who, next, ev);
  return true;
}

function neutralAction(s: MatchState, who: 0 | 1, mask: InputMask, ev: SimEvent[]): void {
  const f = s.f[who];
  const def = CHARS[f.char];
  if (f.buffer?.grab && startThrow(s, who, f.buffer.grab === 'back', ev)) return;
  const mv = pickMove(s, who, 'ground');
  if (mv) { startMove(s, who, mv, ev); return; }
  const dir = toDir(mask, f.facing);
  if (dir >= 7) {
    setState(f, 'prejump'); f.vx = 0;
    f.jumpDir = (dir - 8) * f.facing;
    return;
  }
  if (f.tapAge === 0 && (dir === 6 || dir === 4)) {
    // tapAge===0 代表本步剛完成雙擊
    setState(f, dir === 6 ? 'dash' : 'backdash');
    f.vx = (dir === 6 ? C.DASH_DIST : -C.BACKDASH_DIST) / C.DASH_TICKS * f.facing;
    f.t = 1; f.tapAge = 99; f.tapDir = 5;
    ev.push({ type: 'dash', who });
    return;
  }
  const next: FighterStateName = dir <= 3 ? 'crouch' : dir === 6 ? 'walkF' : dir === 4 ? 'walkB' : 'idle';
  if (next !== f.state) setState(f, next);
  f.crouching = next === 'crouch';
  f.vx = next === 'walkF' ? def.walkF * f.facing : next === 'walkB' ? -def.walkB * f.facing : 0;
}

/** 雙擊偵測：同一水平方向在 12 步內兩次由中立按下。完成時 tapAge 設為 0。 */
function trackTap(f: FighterState): void {
  if (f.tapAge < 99) f.tapAge++;
  const n = f.hist.length;
  const now = n ? f.hist[n - 1].dir : 5;
  const prev = n > 1 ? f.hist[n - 2].dir : 5;
  if ((now === 6 || now === 4) && prev === 5) {
    if (f.tapDir === now && f.tapAge <= C.DOUBLE_TAP) { f.tapAge = 0; } else { f.tapDir = now; f.tapAge = 1; }
  }
}

const LIGHT = new Set(['5LP', '5LK', '2LP', '2LK']);

function endAttack(f: FighterState): void {
  f.move = null; f.moveT = 0; f.cancelTicks = 0; f.segHit = 0;
}

/** 蓄力時要按住的按鍵：該招指令的攻擊鍵 */
const chargeBit = (f: FighterState, m: MoveDef): number => { const c = CHARS[f.char].specials.find((x) => x.move === m.id); return c ? buttonBit(c.button) : 0; };
/** 出招者對這名對手的傷害倍率：蓄力、刀尖與反擊 */
function power(a: FighterState, d: FighterState, m: MoveDef, counter: boolean): number {
  const h = m.hold, w = m.sweet;
  return (h ? h.min + (h.full - h.min) * (a.charge / h.max) : 1) * (w && Math.abs(a.x - d.x) < w.from ? w.weak : 1) * (counter ? m.counter! : 1);
}
/** 盾牌招架：有效期內、面向攻擊者、尚未用掉；擋不了下段與超必殺 */
function parries(d: FighterState, attackerX: number, m: MoveDef): boolean {
  if (d.state !== 'attack' || !d.move || d.segHit || m.guard === 'low' || m.kind === 'super') return false;
  const q = moveOf(d.char, d.move);
  return !!q.parry && activeSegment(q, d.moveT) >= 0 && (attackerX - d.x) * d.facing >= 0;
}

function updateAction(s: MatchState, who: 0 | 1, mask: InputMask, ev: SimEvent[], control: boolean): void {
  const f = s.f[who];
  const foe = s.f[1 - who];
  f.t++;
  if (f.buffer && --f.buffer.ttl < 0) f.buffer = null;
  if (f.throwPose) return;

  switch (f.state) {
    case 'prejump':
      if (f.t >= C.PREJUMP_TICKS) {
        setState(f, 'air'); f.vy = C.JUMP_VY; f.vx = f.jumpDir * C.JUMP_VX; f.airActed = false;
        ev.push({ type: 'jump', who });
      }
      break;
    case 'air': {
      const mv = control ? pickMove(s, who, 'air') : null;
      if (mv) startMove(s, who, mv, ev);
      break;
    }
    case 'land':
      if (f.t > f.landLag) setState(f, 'idle');
      break;
    case 'dash': case 'backdash':
      if (f.t > C.DASH_TICKS) { setState(f, 'idle'); f.vx = 0; }
      break;
    case 'attack': {
      const m = moveOf(f.char, f.move!);
      // 另一鍵晚 1～2 步到：剛起手的輕拳或輕腳直接轉為摔技，單按時不需要等待
      if (control && f.buffer?.grab && LIGHT.has(m.id) && f.moveT <= C.CHORD_TICKS && startThrow(s, who, f.buffer.grab === 'back', ev)) break;
      if (control && tryCancel(s, who, ev)) break;
      if (f.cancelTicks > 0) f.cancelTicks--;
      // 蓄力：停在起手的指定步，放開按鍵或達到上限才繼續
      if (m.hold && f.moveT === m.hold.at + 1 && f.charge < m.hold.max && control && f.prevMask & chargeBit(f, m)) {
        if (++f.charge === m.hold.max) ev.push({ type: 'charged', who });
        break;
      }
      f.moveT++;
      // moveT 由 1 起算，startup + 1 即出招後第 startup 步
      if (m.projectile && !f.emitted && f.moveT === m.startup + 1 && s.phase === 'fight') {
        f.emitted = true;
        const q = fire(s, who, m)!;
        ev.push({ type: 'launch', who, kind: q.kind, x: q.x, y: q.y + C.GROUND_Y, dir: q.dir });
      }
      if (m.freeze && m.freeze.at > 0 && f.moveT === m.freeze.at + 1 && s.phase === 'fight') s.freeze = Math.max(s.freeze, m.freeze.ticks);
      if (m.stance !== 'air' && f.moveT > totalTicks(m)) { endAttack(f); setState(f, 'idle'); f.y = 0; }
      break;
    }
    case 'blockstun': case 'hitstun':
      if (f.stun > 0) { f.stun--; f.crouching = f.state === 'blockstun' ? toDir(mask, f.facing) <= 3 : f.crouching; }
      else setState(f, f.crouching ? 'crouch' : 'idle');
      break;
    case 'down':
      if (f.t > C.DOWN_TICKS) setState(f, 'wakeup');
      break;
    case 'wakeup':
      if (f.t > C.WAKEUP_TICKS) { setState(f, 'idle'); f.throwGuard = C.WAKE_GUARD; }
      break;
    default: break;
  }

  if (isNeutral(f) || (f.state === 'land' && f.t > f.landLag)) {
    // 恢復可行動：結束自己承受的連段
    if (f.comboHits > 0) {
      ev.push({ type: 'comboEnd', defender: who, hits: f.comboHits, damage: f.comboDamage });
      f.comboHits = 0; f.comboDamage = 0; f.juggleBy = 0;
    }
    if (s.cfg.training && f.hp <= 0) f.hp = maxHp(f.char);
    faceOpponent(f, foe);
    if (control) neutralAction(s, who, mask, ev);
    else { f.vx = 0; if (f.state !== 'idle') setState(f, 'idle'); }
  }
}

function faceOpponent(f: FighterState, foe: FighterState): void {
  const want: 1 | -1 = foe.x === f.x ? f.facing : foe.x > f.x ? 1 : -1;
  if (want !== f.facing) { f.facing = want; clearInput(f); }
}

function updatePhysics(f: FighterState, who: 0 | 1, ev: SimEvent[]): void {
  if (f.state === 'attack' && f.move) {
    const m = moveOf(f.char, f.move);
    if (m.stance !== 'air') {
      let dx = 0;
      // 單段招接觸後停止前移，避免穿過被擊飛的對手
      const contacted = m.hits.length === 1 && f.segHit !== 0;
      if (m.motion && !contacted && f.moveT >= m.motion.from && f.moveT <= m.motion.to) {
        dx = (m.motion.dx / (m.motion.to - m.motion.from + 1)) * f.facing;
      }
      if (m.lift) {
        const { from, to, height } = m.lift;
        const k = (f.moveT - from) / (to - from);
        const y = k > 0 && k < 1 ? -4 * height * k * (1 - k) : 0;
        if (f.y < 0 && y === 0) ev.push({ type: 'land', who });
        f.y = y;
      }
      f.x += dx;
      applyKnock(f);
      return;
    }
  }
  if (f.throwPose) { applyKnock(f); return; }
  if (f.y < 0 || f.vy < 0) {
    f.x += f.vx;
    f.y += f.vy;
    f.vy += C.GRAVITY;
    if (f.y >= 0) {
      f.y = 0; f.vy = 0; f.vx = 0;
      if (f.state === 'airhit') { setState(f, 'down'); ev.push({ type: 'down', who }); }
      else if (f.state === 'ko') { f.t = 1000; ev.push({ type: 'down', who }); }
      else {
        f.landLag = f.state === 'attack' ? C.LAND_ATTACK_TICKS : C.LAND_TICKS;
        endAttack(f);
        setState(f, 'land');
        ev.push({ type: 'land', who });
      }
    }
  } else if (f.state === 'walkF' || f.state === 'walkB' || f.state === 'dash' || f.state === 'backdash') {
    f.x += f.vx;
  }
  applyKnock(f);
}

function applyKnock(f: FighterState): void {
  if (f.knockTicks > 0) { f.x += f.knock; f.knockTicks--; }
}

const MIN_X = C.STAGE_MARGIN;
const MAX_X = C.STAGE_W - C.STAGE_MARGIN;

function resolveSpace(s: MatchState, prevX: readonly [number, number]): void {
  const [a, b] = s.f;
  a.x = clamp(a.x, MIN_X, MAX_X); b.x = clamp(b.x, MIN_X, MAX_X);
  const pa = pushBox(a), pb = pushBox(b);
  if (pa && pb && overlaps(pa, pb)) {
    const side = prevX[0] !== prevX[1] ? Math.sign(prevX[1] - prevX[0]) : a.facing;
    // side=1 代表 a 在左
    const need = 28 - (b.x - a.x) * side;
    if (need > 0) {
      a.x -= (need / 2) * side; b.x += (need / 2) * side;
      for (const [p, q, sg] of [[a, b, side], [b, a, -side]] as const) {
        const c = clamp(p.x, MIN_X, MAX_X);
        if (c !== p.x) { p.x = c; q.x = clamp(c + 28 * sg, MIN_X, MAX_X); }
      }
    }
  }
  const gap = Math.abs(a.x - b.x) - C.MAX_SEPARATION;
  if (gap > 0) {
    const dir = Math.sign(b.x - a.x);
    const outA = Math.max(0, (prevX[0] - a.x) * dir), outB = Math.max(0, (b.x - prevX[1]) * dir);
    const sum = outA + outB;
    const ra = sum > 0 ? outA / sum : 0.5;
    a.x += dir * gap * ra; b.x -= dir * gap * (1 - ra);
  }
}

function canGuard(f: FighterState): boolean {
  return !isAirborne(f) && (isNeutral(f) || f.state === 'blockstun' || (f.state === 'land' && f.landLag <= C.LAND_TICKS));
}

/** 判斷防守方是否成功防禦；blockstun 期間自動維持防禦，但高低段仍須正確。 */
export function guards(def: FighterState, attackerX: number, m: MoveDef): boolean {
  if (!canGuard(def)) return false;
  const away = def.x < attackerX ? Btn.L : def.x > attackerX ? Btn.R : def.facing === 1 ? Btn.L : Btn.R;
  const toward = away === Btn.L ? Btn.R : Btn.L;
  const held = def.prevMask;
  const back = (held & away) !== 0 && (held & toward) === 0;
  if (!back && def.state !== 'blockstun') return false;
  const low = (held & Btn.D) !== 0 && (held & Btn.U) === 0;
  if (m.guard === 'overhead') return !low;
  if (m.guard === 'low') return low;
  return true;
}

interface Contact { atk: 0 | 1; m: MoveDef; seg: number; x: number; y: number; guarded: boolean; parried: boolean; counter: boolean }

function findContact(s: MatchState, atk: 0 | 1, dx: number): Contact | null {
  const a = s.f[atk], d = s.f[1 - atk];
  if (a.state !== 'attack' || !a.move || invulnerable(d)) return null;
  const m = moveOf(a.char, a.move);
  const seg = activeSegment(m, a.moveT);
  if (seg < 0 || (a.segHit & (1 << seg))) return null;
  if (d.state === 'airhit' && d.juggleBy !== a.attackId) return null;
  const box = hitBox(a, dx);
  if (!box) return null;
  const q = m.hits[seg].tip, tip = q && [a.x + q[0] * a.facing, a.y + q[1]];
  let best: { x: number; y: number; area: number } | null = null;
  for (const h of hurtBoxes(d)) {
    if (!overlaps(box, h)) continue;
    const i = intersection(box, h);
    if (tip) {
      const x = clamp(tip[0], i.x, i.x + i.w), y = clamp(tip[1], i.y, i.y + i.h), area = -Math.hypot(x - tip[0], y - tip[1]);
      if (!best || area > best.area) best = { x, y, area };
      continue;
    }
    const area = i.w * i.h;
    if (!best || area > best.area) best = { x: i.x + i.w / 2, y: i.y + i.h / 2, area };
  }
  if (!best) return null;
  return { atk, m, seg, x: best.x, y: best.y, guarded: guards(d, a.x, m), parried: parries(d, a.x, m), counter: !!m.counter && d.state === 'attack' };
}

const gain = (f: FighterState, n: number): void => {
  if (f.state === 'attack' && f.move && moveOf(f.char, f.move).kind === 'super') return;
  f.meter = clamp(f.meter + n, 0, C.MAX_METER);
};

/** 遠離 foe 的方向；飛行物改用飛行方向 shotDir。 */
const awayFrom = (f: FighterState, foe: FighterState): number => (f.x === foe.x ? -f.facing : Math.sign(f.x - foe.x));

function setKnock(f: FighterState, foe: FighterState, push: number, shotDir?: 1 | -1): void {
  const dir = shotDir ?? awayFrom(f, foe);
  const room = dir > 0 ? MAX_X - f.x : f.x - MIN_X;
  const own = Math.min(push, Math.max(0, room));
  f.knock = (own / C.KNOCK_TICKS) * dir; f.knockTicks = C.KNOCK_TICKS;
  // 飛行物離手後不會把發射者推回去
  if (push > own && !shotDir && !isAirborne(foe)) {
    foe.knock = -((push - own) / C.KNOCK_TICKS) * dir; foe.knockTicks = C.KNOCK_TICKS;
  }
}

/** prior：計算連段修正用的先前連擊數，省略時為目前連擊數 */
function dealDamage(s: MatchState, atk: 0 | 1, base: number, prior?: number): number {
  const a = s.f[atk], d = s.f[1 - atk];
  d.comboHits++;
  // 以百分整數計算，避免浮點誤差影響向下取整
  const pct = Math.max(C.COMBO_MIN * 100, 100 - Math.round(C.COMBO_STEP * 100) * Math.min(prior ?? Infinity, d.comboHits - 1));
  const dmg = Math.floor((base * pct) / 100);
  d.hp = Math.max(0, d.hp - dmg);
  d.comboDamage += dmg; d.lastDamage = dmg;
  a.maxCombo = Math.max(a.maxCombo, d.comboHits);
  return dmg;
}

function enterHit(f: FighterState, foe: FighterState, m: Pick<MoveDef, 'guard' | 'hitstun'>, push: number, knockdown: boolean, juggleId: number, shotDir?: 1 | -1): void {
  const air = isAirborne(f);
  const crouch = f.state === 'crouch' || (f.crouching && (f.state === 'hitstun' || f.state === 'blockstun'))
    || (f.state === 'attack' && f.move !== null && moveOf(f.char, f.move).stance === 'crouch');
  endAttack(f);
  f.buffer = null; f.guarding = false; f.throwPose = null; f.hitLow = m.guard === 'low';
  const dead = f.hp <= 0;
  const dir = shotDir ?? awayFrom(f, foe);
  if (dead || knockdown || air) {
    setState(f, 'airhit');
    f.juggleBy = juggleId;
    f.vy = dead ? -4.2 : air && !knockdown ? -2.4 : -3.6;
    f.vx = dir * (dead ? 2.2 : 1.6);
    f.y = Math.min(f.y, -0.01);
    f.stun = 0; f.knockTicks = 0;
  } else {
    setState(f, 'hitstun');
    f.stun = m.hitstun; f.crouching = crouch; f.vx = 0;
    setKnock(f, foe, push, shotDir);
  }
}

/** 招架成功：攻方這一段作廢並露出破綻，守方立刻改出反斬 */
function riposte(s: MatchState, who: 0 | 1, c: Pick<Contact, 'x' | 'y'>, ev: SimEvent[], shot = false): void {
  const f = s.f[who], foe = s.f[1 - who], q = moveOf(f.char, f.move!).parry!;
  if (!shot) { endAttack(foe); foe.buffer = null; foe.vx = 0; if (foe.y === 0) { setState(foe, 'hitstun'); foe.stun = C.PARRY_STUN; foe.hitLow = false; foe.crouching = false; } else { setState(foe, 'air'); foe.airActed = true; foe.vy = Math.max(0, foe.vy); } }
  gain(f, C.METER.hitNormal);
  startMove(s, who, q.riposte, ev);
  s.hitstop = Math.max(s.hitstop, C.PARRY_STOP);
  ev.push({ type: 'parry', who, x: c.x, y: c.y + C.GROUND_Y });
}
/** 鎖鏈把對手拉到面前；拉完後短時間不能被抓，留給對手反應 */
function reel(a: FighterState, d: FighterState, to: number): void {
  const gap = Math.abs(d.x - a.x) - to;
  if (gap > 0) { d.knock = (gap / C.PULL_TICKS) * Math.sign(a.x - d.x); d.knockTicks = C.PULL_TICKS; a.knockTicks = 0; }
  d.throwGuard = d.stun + C.PULL_GUARD;
}

function applyContacts(s: MatchState, contacts: Contact[], ev: SimEvent[]): void {
  for (const c of contacts) {
    const who = c.atk, dw = (1 - c.atk) as 0 | 1;
    const a = s.f[who], d = s.f[dw];
    const h = c.m.hits[c.seg];
    const heavy = c.m.kind !== 'normal' || c.m.hitstop >= 7;
    // 相打時攻方可能已被打斷，招式資料使用快照 c.m
    if (a.state === 'attack') a.segHit |= 1 << c.seg;
    const isSuper = c.m.kind === 'super', stop = h.stop ?? c.m.hitstop;
    // 同一步已被別的攻擊打中時，招架與破防都不成立
    if (c.parried && d.state === 'attack') { riposte(s, dw, c, ev); continue; }
    if (c.guarded && c.m.hold?.crush && a.charge >= c.m.hold.max) {
      // 破防：這一擊不扣血，守方長時間站著不能動
      gain(a, C.METER.blocked);
      endAttack(d); d.buffer = null; d.guarding = false; d.hitLow = false; d.crouching = false;
      setState(d, 'hitstun'); d.stun = C.CRUSH_TICKS; d.vx = 0; setKnock(d, a, 8);
      s.hitstop = Math.max(s.hitstop, stop + 4);
      ev.push({ type: 'crush', attacker: who, x: c.x, y: c.y + C.GROUND_Y });
      continue;
    }
    if (c.guarded) {
      const chip = c.m.kind === 'normal' ? 0 : Math.min(Math.floor(h.damage * C.CHIP_RATE), Math.max(0, d.hp - 1));
      d.hp -= chip;
      if (!isSuper) gain(a, C.METER.blocked);
      gain(d, C.METER.guard);
      d.crouching = (d.prevMask & Btn.D) !== 0;
      setState(d, 'blockstun'); d.stun = c.m.blockstun; d.vx = 0;
      setKnock(d, a, h.push);
      ev.push({ type: 'block', attacker: who, x: c.x, y: c.y + C.GROUND_Y, heavy, chip, move: c.m.id });
    } else {
      // 超必殺的各段不互相折減，只依施放前的連段折減
      if (isSuper && a.chainBase < 0) a.chainBase = d.comboHits;
      const grounded = !isAirborne(d), dmg = dealDamage(s, who, Math.round(h.damage * power(a, d, c.m, c.counter)), isSuper ? a.chainBase : undefined);
      if (!isSuper) gain(a, c.m.kind === 'normal' ? C.METER.hitNormal : C.METER.hitSpecial);
      gain(d, C.METER.hurt);
      enterHit(d, a, c.m, h.push, h.knockdown || c.counter, a.attackId);
      if (c.m.pull && grounded && d.state === 'hitstun') reel(a, d, c.m.pull);
      if (a.state === 'attack' && a.cancelTicks === 0) a.cancelTicks = C.CANCEL_WINDOW;
      ev.push({ type: 'hit', attacker: who, x: c.x, y: c.y + C.GROUND_Y, damage: dmg, heavy, move: c.m.id, last: c.seg === c.m.hits.length - 1, combo: d.comboHits, ko: d.hp <= 0, ...(c.counter && { counter: true }) });
    }
    s.hitstop = Math.max(s.hitstop, stop);
  }
}

/** 不由拳腳直接造成的攻擊（飛行物、範圍型超必殺）的共同結算 */
interface Remote {
  owner: 0 | 1; target: 0 | 1; block: boolean; m: MoveDef; dir: 1 | -1; x: number; y: number;
  damage: number; chip: number; push: number; stun: number; stop: number; last: boolean;
  juggle: number; prior?: number; tag: { shot: ShotTag } | { area: AreaTag };
}
function applyRemote(s: MatchState, e: Remote, ev: SimEvent[]): void {
  const a = s.f[e.owner], d = s.f[e.target], y = e.y + C.GROUND_Y, isSuper = e.m.kind === 'super';
  // 同一步已被拳腳打中者不再算防禦
  if (e.block && canGuard(d)) {
    const chip = Math.min(e.chip, Math.max(0, d.hp - 1));
    d.hp -= chip;
    if (!isSuper) gain(a, C.METER.blocked);
    gain(d, C.METER.guard);
    d.crouching = (d.prevMask & Btn.D) !== 0;
    setState(d, 'blockstun'); d.stun = e.stun; d.vx = 0;
    setKnock(d, a, e.push, e.dir);
    ev.push({ type: 'block', attacker: e.owner, x: e.x, y, heavy: true, chip, move: e.m.id, ...e.tag });
  } else {
    const dmg = dealDamage(s, e.owner, e.damage, e.prior);
    if (!isSuper) gain(a, C.METER.hitSpecial);
    gain(d, C.METER.hurt);
    enterHit(d, a, { guard: e.m.guard, hitstun: e.stun }, e.push, false, e.juggle, e.dir);
    // 多段招未打完前強制站立，蹲姿被打中時後續才不會落空
    if (!e.last) d.crouching = false;
    ev.push({ type: 'hit', attacker: e.owner, x: e.x, y, damage: dmg, heavy: true, move: e.m.id, last: e.last, combo: d.comboHits, ko: d.hp <= 0, ...e.tag });
  }
  s.hitstop = Math.max(s.hitstop, e.stop);
}
function applyShots(s: MatchState, hits: { event: ShotEvent; shot: Projectile }[], ev: SimEvent[]): void {
  for (const { event: e, shot: q } of hits) {
    const d = s.f[e.target];
    // 盾牌也能擋下一顆普通氣功波，但攻方在遠處，不會因此硬直
    if (e.type === 'hit' && parries(d, d.x - q.dir, moveOf(s.f[e.owner].char, q.move))) { riposte(s, e.target, e, ev, true); continue; }
    const m = moveOf(s.f[e.owner].char, q.move);
    applyRemote(s, { owner: e.owner, target: e.target, block: e.type === 'block', m, dir: q.dir, x: e.x, y: e.y, damage: m.hits[0].damage, chip: e.damage, push: Math.abs(e.push), stun: e.stun, stop: m.hitstop, last: true, juggle: 0, tag: { shot: { kind: q.kind, dir: q.dir } } }, ev);
  }
}
function applyCasts(s: MatchState, hits: CastHit[], ev: SimEvent[]): void {
  for (const { event: e, cast: c, x, y } of hits) {
    const m = moveOf(c.id, c.move), power = m.hits[e.index].damage, last = e.index === m.hits.length - 1;
    // 同一招的各段不互相折減，只依施放前的連段折減
    if (c.base < 0) c.base = s.f[e.target].comboHits;
    applyRemote(s, { owner: e.owner, target: e.target, block: e.type === 'block', m, dir: c.dir, x, y, damage: power, chip: Math.round(power * C.CHIP_RATE), push: Math.abs(e.push), stun: e.stun, stop: e.stop, last, juggle: c.attackId, prior: c.base, tag: { area: { char: c.id, index: e.index, dir: c.dir } } }, ev);
  }
}

function endRound(s: MatchState, result: RoundResult, by: 'ko' | 'time', ev: SimEvent[]): void {
  s.phase = 'roundEnd'; s.phaseT = 0; s.result = result; s.resultBy = by;
  if (result === 'p1') s.wins[0]++;
  if (result === 'p2') s.wins[1]++;
  s.hitstop = C.KO_FREEZE; s.shots = []; s.casts = []; s.freeze = 0; dropThrows(s);
  ev.push({ type: 'roundEnd', result, by });
}

function judge(s: MatchState, ev: SimEvent[]): void {
  if (s.cfg.training) return;
  const [a, b] = s.f;
  const ka = a.hp <= 0, kb = b.hp <= 0;
  if (ka || kb) endRound(s, ka && kb ? 'draw' : ka ? 'p2' : 'p1', 'ko', ev);
  else if (s.timer <= 0) {
    // 生命上限不同，時間到以剩餘比例判定
    const d = a.hp * maxHp(b.char) - b.hp * maxHp(a.char);
    endRound(s, d === 0 ? 'draw' : d > 0 ? 'p1' : 'p2', 'time', ev);
  }
}

/** 推進一步。狀態就地更新並回傳本步事件。 */
export function step(s: MatchState, p1: InputMask, p2: InputMask): { state: MatchState; events: SimEvent[] } {
  const ev: SimEvent[] = [];
  s.tick++;
  if (s.phase === 'matchEnd') return { state: s, events: ev };
  s.phaseT++;

  if (s.phase === 'intro') {
    if (s.phaseT === 1) ev.push({ type: 'roundStart', round: s.round });
    s.f.forEach((f, i) => { f.t++; f.prevMask = i === 0 ? p1 : p2; });
    if (s.phaseT >= C.INTRO_TICKS) { s.phase = 'fight'; s.phaseT = 0; ev.push({ type: 'fight' }); }
    return { state: s, events: ev };
  }

  const control = s.phase === 'fight';
  const masks: readonly [InputMask, InputMask] = control ? [p1, p2] : [0, 0];
  if (control) { s.f.forEach((f, i) => { readInput(f, masks[i]); trackTap(f); }); }

  if (s.hitstop > 0) { s.hitstop--; return { state: s, events: ev }; }

  // 超必殺停頓：雙方、計時與飛行物全部定格，輸入仍會記錄
  if (s.freeze > 0) { s.freeze--; return { state: s, events: ev }; }

  for (const c of s.casts) c.t++;
  updateAction(s, 0, masks[0], ev, control);
  updateAction(s, 1, masks[1], ev, control);
  if (s.cfg.training && s.cfg.infiniteMeter) {
    for (const f of s.f) if (!(f.state === 'attack' && f.move && moveOf(f.char, f.move).kind === 'super')) f.meter = C.MAX_METER;
  }

  const prevX: [number, number] = [s.f[0].x, s.f[1].x];
  updatePhysics(s.f[0], 0, ev); updatePhysics(s.f[1], 1, ev);
  resolveSpace(s, prevX);

  // 收招時已在空中交換位置者，回到中立才轉身（面向於攻擊中鎖定）
  s.f.forEach((f, i) => {
    const foe = s.f[1 - i];
    const back = toDir(f.prevMask, f.facing) % 3 === 1;
    const incoming = s.shots.some((q) => q.owner !== i && (f.x - q.x) * q.dir > -20 && Math.abs(f.x - q.x) < 130)
      || s.casts.some((c) => c.owner !== i && threatens(c, f.x));
    f.guarding = control && canGuard(f) && back && (incoming || (foe.state === 'attack' && Math.abs(foe.x - f.x) < 130));
  });

  if (s.phase === 'fight') {
    const contacts = ([0, 1] as const)
      .map((i) => findContact(s, i, s.f[i].x - prevX[i]))
      .filter((c): c is Contact => c !== null);
    // 鐵扇反射：有效期內只反射一顆，之後歸反射者所有
    s.f.forEach((f, i) => {
      const who = i as 0 | 1, m = f.state === 'attack' && f.move ? moveOf(f.char, f.move) : null;
      if (!m?.reflect || f.segHit || activeSegment(m, f.moveT) < 0) return;
      const q = s.shots.find((x) => canReflect(x, who, f.x, f.facing, m.reflect!));
      if (!q) return;
      f.segHit = 1; reflect(q, who); gain(f, C.METER.hitNormal); s.hitstop = Math.max(s.hitstop, 6);
      ev.push({ type: 'reflect', who, x: q.x, y: q.y + C.GROUND_Y, kind: q.kind });
    });
    const shotHits = advanceShots(s, (q, m) => {
      const id = (1 - q.owner) as 0 | 1, d = s.f[id];
      // 防禦依來波方向判定；被打飛中的對手不能再被追打，與一般招式相同
      return { id, hp: d.hp, boxes: hurtBoxes(d), blocking: guards(d, d.x - q.dir, m), invulnerable: invulnerable(d) || d.state === 'airhit' };
    });
    const castHits = runCasts(s, (c, m) => {
      const id = (1 - c.owner) as 0 | 1, d = s.f[id];
      return { id, hp: d.hp, boxes: hurtBoxes(d), blocking: guards(d, d.x - c.dir, m), invulnerable: invulnerable(d) || (d.state === 'airhit' && d.juggleBy !== c.attackId) };
    }, ev);
    if (contacts.length) applyContacts(s, contacts, ev);
    if (shotHits.length) applyShots(s, shotHits, ev);
    if (castHits.length) applyCasts(s, castHits, ev);
    runThrows(s, ev, (who, base, x, back) => {
      const damage = dealDamage(s, who, base, 0), d = s.f[1 - who];
      gain(s.f[who], C.METER.hitNormal); gain(d, C.METER.hurt);
      s.hitstop = Math.max(s.hitstop, C.THROW_HITSTOP);
      ev.push({ type: 'slam', attacker: who, x, damage, back, ko: d.hp <= 0 });
    });
    dropInterrupted(s);
    // 蓄力者在同一步被打斷時不進入停頓
    if (s.freeze > 0 && !s.f.some((f) => f.state === 'attack' && f.move && moveOf(f.char, f.move).freeze)) s.freeze = 0;
    if (!s.cfg.training) s.timer--;
    judge(s, ev);
    return { state: s, events: ev };
  }

  // roundEnd：敗者落地後維持 KO，勝者擺勝利姿勢
  s.f.forEach((f, i) => {
    if (f.state === 'down' && f.hp <= 0) setState(f, 'ko');
    const won = s.result === (i === 0 ? 'p1' : 'p2');
    if (won && s.phaseT > 50 && f.y === 0 && f.state === 'idle') setState(f, 'win');
  });
  if (s.phaseT >= C.ROUND_END_TICKS) {
    const w = s.wins[0] >= C.WINS_NEEDED ? 0 : s.wins[1] >= C.WINS_NEEDED ? 1 : null;
    if (w !== null) { s.phase = 'matchEnd'; s.phaseT = 0; s.winner = w; ev.push({ type: 'matchEnd', winner: w }); }
    else { if (s.result !== 'draw') s.round++; resetRound(s); }
  }
  return { state: s, events: ev };
}
