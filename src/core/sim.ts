import * as C from '../data/constants';
import { cancelsOf, CHARS, maxHp, moveOf, totalTicks } from '../data/moves';
import { buttonBit, matchMotion, pushHistory, toDir } from '../input/command';
import type { ShotEvent } from './shot';
import { beginCast, dropInterrupted, runCasts, threatens, type CastHit } from './casts';
import { dropThrows, runThrows, startThrow } from './throws';
import { effectiveMask, KICK, PUNCH, readArts } from './arts';
import { runRush, settle } from './rush';
import { newCharge, trackCharge, turnCharge } from './charge';
import { newWind, resetWind, trackWind, windWaits } from './wind';
import { runAirThrows } from './airthrow';
import { advanceShots, canFire, canReflect, fire, reflect, shotCore } from './projectiles';
import { birdHits, birdInterrupts, birdReady, birdThreat, birdTouches, moveBirds, newBird, orderBird, type BirdHit } from './bird';
import { cutHammers, hammerReady, moveHammers, newHammer } from './hammer';
import { edgeNow, strikeOf, surfOf, sweepHits, sweepMeets, weaponOf } from './weapon';
import { activeSegment, hitBox, hurtBoxes, invulnerable, isAirborne, pushBox } from './boxes';
import { intersection, overlaps } from './geometry';
import {
  ATTACK_BUTTONS, Btn,
  type AttackButton, type CharId, type Projectile, type FighterState, type FighterStateName, type InputMask,
  type AreaTag, type ShotTag, type MatchConfig, type MatchState, type MoveDef, type RoundResult, type SimEvent,
} from './types';

const ATTACK_MASK = Btn.LP | Btn.MP | Btn.HP | Btn.LK | Btn.MK | Btn.HK;

export function createFighter(char: CharId, x: number, facing: 1 | -1, meter = 0): FighterState {
  return {
    char, x, y: 0, vx: 0, vy: 0, facing, hp: maxHp(char), meter,
    state: 'idle', t: 0, stun: 0, landLag: 0, crouching: false, hitLow: false,
    knock: 0, knockTicks: 0, jumpDir: 0, airActed: false,
    move: null, moveT: 0, attackId: 0, emitted: false, charge: 0, chainBase: -1, segHit: 0, cancelTicks: 0, juggleBy: 0,
    prevMask: 0, hist: [], buffer: null, tapDir: 5, tapAge: 99, guarding: false,
    chord: [99, 99], techPress: false, throwGuard: 0, throwPose: null,
    comboHits: 0, comboDamage: 0, lastDamage: 0, maxCombo: 0,
    holdKey: 0, guardReady: false, boost: false, boosted: false, pend: null, juggle: 0, wall: false, bounced: false, raw: 0, gained: false,
    hops: 0, walled: false, wallT: 0, wallDir: 1, floor: false, follow: 0, sonic: CHARS[char].arts?.some((a) => a.charge) ? newCharge() : null, wind: CHARS[char].wind ? newWind() : null,
    ...(CHARS[char].weapon?.chains && { hammer: newHammer() }), ...(CHARS[char].surge && { surge: 0, surgeCool: 0 }), ...(CHARS[char].arts?.some((a) => a.dash) && { run: 99 }), ...(CHARS[char].bird && { bird: newBird(x, facing) }),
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
  f.hist.length = 0; f.buffer = null; f.pend = null; f.tapDir = 5; f.tapAge = 99;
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

/** 同一步按下兩顆以上的拳，或兩顆以上的腳 */
const several = (pressed: InputMask): boolean => [PUNCH, KICK].some((k) => { const n = pressed & k; return (n & (n - 1)) !== 0; });

/** 記錄輸入、偵測指令並放入預輸入緩衝。打擊停頓中也會執行。 */
function readInput(f: FighterState, mask: InputMask): void {
  const dir = toDir(mask, f.facing);
  let pressed = mask & ~f.prevMask & ATTACK_MASK;
  f.prevMask = mask;
  pushHistory(f.hist, { dir, pressed });
  const both = trackChord(f, pressed);
  if (both) f.techPress = true;
  const def = CHARS[f.char];
  if (f.run !== undefined) f.run = f.state === 'dash' ? 0 : Math.min(99, f.run + 1);
  if (f.sonic) trackCharge(f, dir, def.arts!);
  if (f.wind && trackWind(f, mask, pressed)) {
    // 兩鍵配對：只有完整的超必殺指令優先，其餘解讀一律讓給蓄力；剛起手的重攻擊收回
    if (readArts(f, mask, pressed, true)) { resetWind(f); return; }
    const k = def.wind!.keys; pressed &= ~(Btn[k[0]] | Btn[k[1]]);
    if (f.buffer && !f.buffer.art && k.includes(f.buffer.button)) f.buffer = null;
    if (f.state === 'attack' && f.attackId === f.wind.fresh && f.moveT <= C.EX_TICKS) { endAttack(f); f.airActed = false; setState(f, f.y < 0 ? 'air' : 'idle'); }
  }
  if (def.arts && readArts(f, mask, pressed)) { if (f.wind && f.buffer?.super) resetWind(f); return; }
  if (!pressed) return;
  let best: { super?: string; special?: string; button: AttackButton } | null = null;
  const rank = (b: { super?: string; special?: string }): number => (b.super ? 2 : 0) + (b.special ? 1 : 0);
  for (const b of ATTACK_BUTTONS) {
    if (!(pressed & buttonBit(b))) continue;
    const sup = def.arts ? undefined : def.supers.find((c) => c.button === b && matchMotion(f.hist, c.motion, C.SUPER_WINDOW));
    const spc = def.arts ? undefined : def.specials.find((c) => c.button === b && matchMotion(f.hist, c.motion, C.SPECIAL_WINDOW));
    const cand = { super: sup?.move, special: spc?.move, button: b };
    // 同時按下多鍵時：指令優先，其次較重的攻擊
    if (!best || rank(cand) > rank(best) || (rank(cand) === rank(best) && (b[0] === 'H' || (b[0] === 'M' && best.button[0] === 'L')))) best = cand;
  }
  if (!best) return;
  const old = f.buffer;
  if (old && rank(old) > rank(best) && old.ttl > 0) return;
  f.buffer = { ...best, ttl: C.BUFFER_TICKS, crouch: dir <= 3, dir, ...(several(pressed) && { multi: true }), grab: both && !rank(best) ? (dir % 3 === 1 ? 'back' : 'front') : undefined };
}

const costOf = (m: MoveDef): number => m.cost ?? (m.kind === 'super' ? C.MAX_METER : 0);

function startMove(s: MatchState, who: 0 | 1, id: string, ev: SimEvent[]): void {
  const f = s.f[who];
  const m = moveOf(f.char, id);
  setState(f, 'attack');
  f.move = id; f.moveT = 1; f.segHit = 0; f.cancelTicks = 0; f.emitted = false; f.charge = 0; f.chainBase = -1;
  f.attackId = s.nextAttackId++;
  const b = f.buffer;
  f.wallT = 0; f.follow = 0;
  f.holdKey = b?.held ?? 0; f.guardReady = false; f.raw = 0; f.gained = false; f.boosted = false; f.pend = null;
  if (f.power) delete f.power;
  if (f.jolt) delete f.jolt;
  if (f.haul) delete f.haul;
  // 強化倍率在出招時鎖定，途中結束或開始都不影響這一招
  if (m.fury && f.surge) f.power = CHARS[f.char].surge!.rate;
  // 指令完成到出招之間已按住的步數也算進蓄力；集氣則從架式開始算
  orderBird(f, s.f[1 - who], m);
  if (m.charge) f.charge = b?.age ?? 0;
  if (m.focus) f.charge = 1;
  f.buffer = null;
  // 雷氣：強化一般版，或免除 EX 的消耗；只在真正出招時用掉
  const strong = f.boost && !CHARS[f.char].overload && !!m.art && !m.charge && !m.focus && m.kind === 'special';
  if (strong) { f.boost = false; f.boosted = true; ev.push({ type: 'boost', who, used: true }); }
  if (!(strong && m.art!.ver === 'EX')) f.meter = Math.max(0, f.meter - costOf(m));
  if (m.kind !== 'normal') f.hist.length = 0;
  if (m.stance !== 'air') f.vx = 0;
  if (m.stance === 'air') f.airActed = true;
  beginCast(s, who, m);
  if (m.freeze?.at === 0) s.freeze = Math.max(s.freeze, m.freeze.ticks);
  ev.push({ type: 'moveStart', who, move: id, kind: m.kind });
}

/** 蓄力架式依按住步數改出的招式 */
function chargeStrike(f: FighterState, m: MoveDef, held: number): string {
  const q = m.charge!, lv = (f.boost ? q.boosted : q.levels).filter((t) => held >= t).length;
  return q.strikes[Math.min(lv, q.strikes.length - 1)] + (f.boost ? '+' : '');
}
/** 資料驅動的指令技：確認姿勢與資源後回傳招式；資源不足就拒絕並清掉緩衝，不會改出別的招 */
function pickArt(s: MatchState, who: 0 | 1, stance: 'ground' | 'air', ev: SimEvent[]): string | null {
  const f = s.f[who], b = f.buffer!, def = CHARS[f.char], a = def.arts!.find((x) => x.id === b.art)!, id = a[stance]?.[b.ver!];
  if (!id || (stance === 'air' && f.airActed)) return null;
  const m = def.moves[id], free = f.boost && !def.overload && m.kind === 'special' && b.ver === 'EX', need = free ? 0 : costOf(m);
  if (m.minHeight && f.y > -m.minHeight) return null;
  const deny = (reason: 'meter' | 'boost' | 'shot' | 'surge' | 'bird', n = need): null => {
    // 寬鬆的角色：指令失敗不吞掉按鍵，改當成同一顆鍵的普通技
    const dir = f.hist[f.hist.length - 1]?.dir ?? 5; f.buffer = def.lenient ? { button: b.button, ttl: b.ttl, crouch: dir <= 3, dir, multi: true } : null;
    ev.push({ type: 'deny', who, reason, need: n }); return null;
  };
  if (m.surge && (f.surge || f.surgeCool)) return deny('surge', f.surge || f.surgeCool);
  if (m.needs === 'bird' && !birdReady(f)) return deny('bird');
  if (m.focus && f.boost) return deny('boost');
  if (f.meter < need) return deny('meter');
  if (!canFire(s, who, m)) return b.ttl <= 0 ? deny('shot') : null;
  if (m.charge) return b.released ? chargeStrike(f, m, b.age!) : id;
  return f.boost && !def.overload && b.ver !== 'EX' && def.moves[id + '+'] ? id + '+' : id;
}

/** 緩衝中的按鍵會打出哪一招；只看招式，不檢查資源 */
function peek(f: FighterState, stance: 'ground' | 'air', plain: boolean): string | undefined {
  const b = f.buffer!, def = CHARS[f.char]; if (b.art) return def.arts!.find((a) => a.id === b.art)![stance]?.[b.ver!];
  return (plain ? undefined : def.commands?.find((c) => c.button === b.button && c.dirs.includes(b.dir ?? 5) && (c.stance === 'air' ? stance === 'air' : stance === 'ground' && !b.crouch))?.move) ?? def.normals[stance === 'air' ? 'air' : b.crouch ? 'crouch' : 'stand'][b.button];
}
/** 依目前狀態挑出緩衝中可執行的招式。 */
function pickMove(s: MatchState, who: 0 | 1, stance: 'ground' | 'air', ev: SimEvent[], plain = false): string | null {
  const f = s.f[who];
  // 戰鎚還沒收回：兵器招先留在緩衝裡，不會拋出第二次
  if (f.buffer && !hammerReady(f) && CHARS[f.char].moves[peek(f, stance, plain) ?? '']?.needs === 'hammer') return null;
  const b = f.buffer;
  if (!b) return null;
  if (b.art) { const id = pickArt(s, who, stance, ev); return id || f.buffer?.art || !f.buffer ? id : pickMove(s, who, stance, ev, plain); }
  const def = CHARS[f.char];
  // 方向專屬技優先於同鍵普通技；連段取消時一律出普通技，不受當下方向影響
  const own = plain ? undefined : def.commands?.find((c) => c.button === b.button && c.dirs.includes(b.dir ?? 5) && (c.stance === 'air' ? stance === 'air' : stance === 'ground' && !b.crouch));
  if (own && !(stance === 'air' && f.airActed)) return own.move;
  if (stance === 'air') return f.airActed ? null : def.normals.air[b.button] ?? null;
  // 自己的同種飛行物還在場上時不能再發射，依序改出一般必殺或同鍵普通技
  const ok = (id: string): boolean => canFire(s, who, moveOf(f.char, id));
  if (b.super && f.meter >= C.MAX_METER && ok(b.super)) return b.super;
  if (b.special && ok(b.special)) return b.special;
  return def.normals[b.crouch ? 'crouch' : 'stand'][b.button] ?? null;
}

function tryCancel(s: MatchState, who: 0 | 1, ev: SimEvent[]): boolean {
  const f = s.f[who];
  if (f.cancelTicks <= 0 || !f.move || !f.buffer || windWaits(f)) return false;
  const rule = cancelsOf(f.char)[f.move];
  const own = !!f.buffer.art && !!rule?.arts?.includes(f.buffer.art);
  if (!rule || (f.buffer.art && !rule.specials && !own && !(rule.supers && f.buffer.super))) return false;
  const next = pickMove(s, who, 'ground', ev, true);
  if (!next) return false;
  const { kind, dash } = moveOf(f.char, next);
  if (dash || (kind === 'normal' ? !rule.normals.includes(next) : !rule.specials && !own && !(rule.supers && kind === 'super'))) return false;
  startMove(s, who, next, ev);
  return true;
}

/** 記下剛由可行動狀態出手的重攻擊；第二顆鍵晚幾步到時可以收回，改成蓄力 */
function freshen(f: FighterState, id: string): void { if (f.wind && moveOf(f.char, id).kind === 'normal' && CHARS[f.char].wind!.keys.some((k) => moveOf(f.char, id).command.endsWith(k))) f.wind.fresh = f.attackId; }

function neutralAction(s: MatchState, who: 0 | 1, mask: InputMask, ev: SimEvent[]): void {
  const f = s.f[who];
  const def = CHARS[f.char];
  if (f.buffer?.grab && startThrow(s, who, f.buffer.grab === 'back', ev)) return;
  const spin = f.wind?.release;
  if (spin && !f.buffer?.super) { f.wind!.release = null; startMove(s, who, spin.move, ev); return; }
  const mv = pickMove(s, who, 'ground', ev);
  if (mv) { startMove(s, who, mv, ev); freshen(f, mv); return; }
  const dir = toDir(mask, f.facing);
  // 蓄力技正在等第二顆同類鍵：先不起跳
  if (dir >= 7 && !(f.sonic && f.pend)) {
    setState(f, 'prejump'); f.vx = 0;
    f.jumpDir = (dir - 8) * f.facing;
    return;
  }
  if (f.tapAge === 0 && (dir === 6 || dir === 4)) {
    // tapAge===0 代表本步剛完成雙擊
    setState(f, dir === 6 ? 'dash' : 'backdash');
    f.vx = (dir === 6 ? C.DASH_DIST * (def.dashRate ?? 1) : -C.BACKDASH_DIST) / C.DASH_TICKS * f.facing * (f.surge ? def.surge?.haste ?? 1 : 1);
    f.t = 1; f.tapAge = 99; f.tapDir = 5;
    ev.push({ type: 'dash', who });
    return;
  }
  const next: FighterStateName = dir <= 3 ? 'crouch' : dir === 6 ? 'walkF' : dir === 4 ? 'walkB' : 'idle';
  if (next !== f.state) setState(f, next);
  f.crouching = next === 'crouch';
  const quick = f.surge ? def.surge?.haste ?? 1 : 1;
  f.vx = next === 'walkF' ? def.walkF * quick * f.facing : next === 'walkB' ? -def.walkB * quick * f.facing : 0;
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

/** 同一次出招接到下一個動作：出招編號、傷害累計與強化倍率都保留，段數重新計算 */
function swap(f: FighterState, id: string): void { f.move = id; f.moveT = 1; f.t = 0; f.segHit = 0; f.cancelTicks = 0; f.follow = 0; }

function endAttack(f: FighterState): void {
  f.move = null; f.moveT = 0; f.cancelTicks = 0; f.segHit = 0; f.follow = 0;
}

/** 派生：疾走中的新輸入，或第一段接觸後窗口內新按下的腳鍵。只認緩衝裡的新按鍵，按住不放不會觸發 */
function derive(s: MatchState, who: 0 | 1, m: MoveDef, ev: SimEvent[]): boolean {
  const f = s.f[who], b = f.buffer;
  if (m.run && b) {
    const id = b.art ? m.run.arts[b.art]?.[b.ver!] : b.grab ? undefined : m.run.strikes[b.button];
    f.buffer = null;
    if (!id) return false;
    const need = costOf(moveOf(f.char, id));
    if (f.meter < need) { ev.push({ type: 'deny', who, reason: 'meter', need }); return false; }
    startMove(s, who, id, ev); return true;
  }
  if (!m.follow || f.follow <= 0) return false;
  const id = b && !b.art && !b.grab && !b.multi ? m.follow.moves[b.button] : undefined;
  if (id) { startMove(s, who, id, ev); return true; }
  f.follow--;
  return false;
}

/** 空襲分支：只認翻轉後的新按鍵，每次空襲一個；下＋腳優先於腳。回傳 true 表示已改出分支 */
function branchOut(s: MatchState, who: 0 | 1, m: MoveDef, ev: SimEvent[]): boolean {
  const f = s.f[who], b = f.buffer, q = m.branch!;
  if (!b || f.moveT < q.from || f.y >= 0) return false;
  const id = b.art || b.grab ? undefined : b.button === 'HP' ? q.grab : b.button[1] !== 'K' ? undefined : b.crouch ? q.low : q.kick;
  f.buffer = null;
  if (!id) return false;
  startMove(s, who, id, ev); return true;
}

/** 攜行飛行：主動脫離的分支優先於其他輸入，指令與摔技都不成立；時間到或不能操控時放手落下 */
function soar(s: MatchState, who: 0 | 1, m: MoveDef, ev: SimEvent[], control: boolean): void {
  const f = s.f[who], b = f.buffer, q = m.fly!; f.buffer = null;
  if (!control || !f.flight || --f.flight <= 0) { dropOff(f); return; }
  if (b) { startMove(s, who, (b.button[1] === 'K' ? q.kick : b.crouch ? q.drop : q.punch)[b.button[0]], ev); delete f.flight; return; }
  f.moveT = (f.moveT % totalTicks(m)) + 1;
}
/** 放開飛鷹：由目前高度自然落下，落地前不能再出招 */
function dropOff(f: FighterState): void { endAttack(f); setState(f, 'air'); f.airActed = true; f.vx = f.vy = 0; f.y = Math.min(f.y, -0.01); delete f.flight; }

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

/** 蓄力架式：放開或蓄滿就出掌；先放開後方向再按後可取消成防禦 */
function holdCharge(s: MatchState, who: 0 | 1, m: MoveDef, mask: InputMask, control: boolean, ev: SimEvent[]): void {
  const f = s.f[who], q = m.charge!, lv = f.boost ? q.boosted : q.levels, dir = toDir(mask, f.facing), back = dir === 4 || dir === 1;
  if (!control) { endAttack(f); f.charge = 0; setState(f, 'idle'); return; }
  if (!back) f.guardReady = true;
  else if (f.guardReady) { endAttack(f); f.charge = 0; setState(f, 'idle'); return; }
  f.charge++; f.moveT++;
  if (lv.includes(f.charge)) ev.push({ type: 'charged', who });
  if (f.prevMask & f.holdKey && f.charge < lv[lv.length - 1]) return;
  startMove(s, who, chargeStrike(f, m, f.charge), ev);
}

function updateAction(s: MatchState, who: 0 | 1, mask: InputMask, ev: SimEvent[], control: boolean): void {
  const f = s.f[who];
  const foe = s.f[1 - who];
  f.t++;
  if (f.surge && f.surgeCool) f.surgeCool--;
  if (f.surge) { if (--f.surge === 0) { if (!CHARS[f.char].surge!.early) f.surgeCool = CHARS[f.char].surge!.cool; ev.push({ type: 'surge', who, on: false }); } } else if (f.surgeCool) f.surgeCool--;
  if (f.buffer?.keep && f.prevMask & f.buffer.held!) f.buffer.keep--;
  else if (f.buffer && --f.buffer.ttl < 0) f.buffer = null;
  if (f.wind) { if (!control) resetWind(f); else if (f.wind.release && --f.wind.release.ttl < 0) f.wind.release = null; }
  if (f.sonic?.short) { f.sonic.short = false; ev.push({ type: 'deny', who, reason: 'charge', need: 0 }); }
  if (f.throwPose) return;

  switch (f.state) {
    case 'prejump':
      // 往上收尾的蓄力技優先於跳躍：按鍵晚幾步到也能由起跳準備改出招
      if (f.sonic && control) {
        const id = f.buffer?.art ? pickMove(s, who, 'ground', ev) : null;
        if (id) { startMove(s, who, id, ev); break; }
        if (f.pend) { f.t--; break; }
      }
      if (f.t >= C.PREJUMP_TICKS) {
        const up = CHARS[f.char].spring ?? 1; setState(f, 'air'); f.vy = C.JUMP_VY * up; f.vx = f.jumpDir * C.JUMP_VX * up * (f.surge ? CHARS[f.char].surge?.haste ?? 1 : 1) * (f.jumpDir * f.facing > 0 ? CHARS[f.char].jump ?? 1 : 1); f.airActed = false; f.hops = 0; f.walled = false; f.wallT = 0;
        ev.push({ type: 'jump', who });
      }
      break;
    case 'air': {
      if (wallJump(s, who, ev, control)) break;
      const grab = CHARS[f.char].airThrow; if (grab && control && f.buffer?.grab && !f.airActed) { startMove(s, who, grab, ev); break; }
      const mv = control ? pickMove(s, who, 'air', ev) : null;
      if (mv) { startMove(s, who, mv, ev); freshen(f, mv); }
      break;
    }
    case 'land':
      if (f.t > f.landLag) setState(f, 'idle');
      break;
    case 'dash': case 'backdash':
      // 前衝派生：不必等前衝結束
      if (f.state === 'dash' && control && f.buffer?.art && CHARS[f.char].arts?.find((a) => a.id === f.buffer!.art)?.dash) { const id = pickMove(s, who, 'ground', ev); if (id) { startMove(s, who, id, ev); break; } }
      if (f.t > C.DASH_TICKS) { setState(f, 'idle'); f.vx = 0; }
      break;
    case 'attack': {
      let m = moveOf(f.char, f.move!);
      if (m.charge) { holdCharge(s, who, m, mask, control, ev); break; }
      if (m.fly) { soar(s, who, m, ev, control); break; }
      if (m.focus) {
        // 集氣：放開或完成後立即恢復行動；滿步數才儲存，畫面最後一格播完才離開
        if (m.focusEnd && f.charge >= m.focus) { if (++f.moveT > m.focus + m.focusEnd) { f.charge = 0; endAttack(f); setState(f, 'idle'); } break; }
        if (f.charge >= m.focus || !control || !(f.prevMask & f.holdKey)) { f.charge = 0; endAttack(f); setState(f, 'idle'); break; }
        f.moveT++;
        if (++f.charge >= m.focus) { if (m.surge) { const q = CHARS[f.char].surge!; f.surge = q.ticks; if (q.early) f.surgeCool = q.cool; ev.push({ type: 'surge', who, on: true }); } else { f.boost = true; ev.push({ type: 'boost', who, used: false }); } }
        break;
      }
      // 另一鍵晚 1～2 步到：剛起手的輕拳或輕腳直接轉為摔技，單按時不需要等待
      if (control && f.buffer?.grab && LIGHT.has(m.id) && f.moveT <= C.CHORD_TICKS && startThrow(s, who, f.buffer.grab === 'back', ev)) break;
      // 雙鍵架式：第二鍵晚幾步到時，剛起手的單鍵攻擊直接轉換
      if (control && m.kind === 'normal' && m.stance === 'stand' && f.moveT <= C.EX_TICKS && f.buffer?.art && CHARS[f.char].arts!.find((a) => a.id === f.buffer!.art)?.duo) { const id = pickMove(s, who, 'ground', ev); if (id) { startMove(s, who, id, ev); break; } }
      const grab = CHARS[f.char].airThrow;
      if (grab && control && f.buffer?.grab && (m.id === 'jLP' || m.id === 'jLK') && f.moveT <= C.CHORD_TICKS) { startMove(s, who, grab, ev); break; }
      if (m.dash) {
        // 位移技：期間再輸入同一招不會留到收招後；尾段可直接接普通技
        const b = f.buffer; if (b?.art && b.art === m.art?.id) f.buffer = null;
        const id = control && b && !b.art && !b.grab && f.moveT > m.dash.free ? pickMove(s, who, 'ground', ev, true) : null;
        if (id) { startMove(s, who, id, ev); break; }
      }
      // 連打完成：剛起手的地面普通技直接取消成連打技
      if (control && m.kind === 'normal' && m.stance !== 'air' && f.buffer?.art && f.moveT <= (CHARS[f.char].arts!.find((a) => a.id === f.buffer!.art)?.taps?.ticks ?? 0)) { const id = pickMove(s, who, 'ground', ev); if (id && moveOf(f.char, id).kind !== 'normal') { startMove(s, who, id, ev); break; } }
      if (control && tryCancel(s, who, ev)) break;
      if (m.stomp && f.follow > 0) {
        // 重壓命中後再按一次腳：沿用同一次出招彈起，傷害與折減接著算
        const b = f.buffer;
        if (control && b && !b.art && !b.grab && b.button[1] === 'K') { swap(f, m.stomp.up); f.y = Math.min(f.y, -0.01); f.vx = f.vy = 0; f.buffer = null; ev.push({ type: 'jump', who }); break; }
        f.follow--;
      }
      if (m.fallTo && f.moveT > 4 && f.vy >= 0) { swap(f, m.fallTo); break; }
      if (control && (m.run || m.follow) && derive(s, who, m, ev)) break;
      if (control && m.branch && branchOut(s, who, m, ev)) break;
      if (f.cancelTicks > 0) f.cancelTicks--;
      // 蓄力：停在起手的指定步，放開按鍵或達到上限才繼續
      if (m.hold && f.moveT === m.hold.at + 1 && f.charge < m.hold.max && control && f.prevMask & chargeBit(f, m)) {
        if (++f.charge === m.hold.max) ev.push({ type: 'charged', who });
        break;
      }
      f.moveT++;
      if (m.over && f.boost && f.moveT === m.over.at) { f.boost = false; f.boosted = true; f.move = m.over.move; m = moveOf(f.char, f.move); ev.push({ type: 'boost', who, used: true }); }
      // moveT 由 1 起算，startup + 1 即出招後第 startup 步
      if (m.projectile && !f.emitted && f.moveT === m.startup + 1 && s.phase === 'fight') {
        f.emitted = true;
        const q = fire(s, who, m)!;
        ev.push({ type: 'launch', who, kind: q.kind, x: q.x, y: q.y + C.GROUND_Y, dir: q.dir });
      }
      if (m.freeze && m.freeze.at > 0 && f.moveT === m.freeze.at + 1 && s.phase === 'fight') s.freeze = Math.max(s.freeze, m.freeze.ticks);
      if (m.takeoff && f.moveT > m.startup) {
        // 起飛完成：沿用同一次出招，改為自由飛行
        const q = m.takeoff; f.flight = Math.round(q.ticks * (f.surge ? CHARS[f.char].surge?.flight ?? 1 : 1));
        f.move = q.move; f.moveT = 1; f.y = -q.height; f.vx = f.vy = 0; f.airActed = true; f.buffer = null; break;
      }
      if (m.ghost && f.moveT === m.ghost.from) ev.push({ type: 'warp', who, on: 'out', x: f.x, y: C.GROUND_Y });
      if (m.warp && f.moveT > m.startup) {
        // 分身現身：背後沒有空間就改到正面。沿用同一次出招
        const q = m.warp, side = foe.x === f.x ? f.facing : foe.x > f.x ? 1 : -1, back = foe.x + side * q.gap, room = q.side === 'back' && back >= MIN_X && back <= MAX_X;
        f.x = clamp(room ? back : foe.x - side * q.gap, MIN_X, MAX_X); f.facing = f.x === foe.x ? f.facing : foe.x > f.x ? 1 : -1; clearInput(f);
        swap(f, room || !q.instead ? q.move : q.instead); ev.push({ type: 'warp', who, on: 'in', x: f.x, y: C.GROUND_Y }); break;
      }
      if (m.stance !== 'air' && f.moveT > (m.react ? f.span ?? 0 : totalTicks(m))) { endAttack(f); setState(f, 'idle'); f.y = 0; }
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
      f.comboHits = 0; f.comboDamage = 0; f.juggleBy = 0; f.juggle = 0; f.bounced = false; f.wall = false; f.floor = false;
    }
    if (s.cfg.training && f.hp <= 0) f.hp = maxHp(f.char);
    faceOpponent(f, foe);
    if (control) neutralAction(s, who, mask, ev);
    else { f.vx = 0; if (f.state !== 'idle') setState(f, 'idle'); }
  }
}

/** 三角跳躍：空中靠牆時新輸入「上＋遠離牆」。先貼牆幾步再朝場內蹬出，每次離地一次；回傳 true 表示正貼在牆上 */
function wallJump(s: MatchState, who: 0 | 1, ev: SimEvent[], control: boolean): boolean {
  const f = s.f[who], q = CHARS[f.char].wallJump;
  if (!q) return false;
  if (f.wallT > 0) {
    f.wallT++;
    if (f.wallT <= q.stick) { f.vx = f.vy = 0; return true; }
    if (f.wallT === q.stick + 1) { faceOpponent(f, s.f[1 - who]); f.vx = f.wallDir * q.vx; f.vy = q.vy; }
    return false;
  }
  const dir = f.x <= MIN_X + WALL_NEAR ? 1 : f.x >= MAX_X - WALL_NEAR ? -1 : 0, n = f.hist.length, want = dir * f.facing > 0 ? 9 : 7;
  if (!control || !dir || f.walled || f.y > -WALL_LOW || n < 2 || f.hist[n - 1].dir !== want || f.hist[n - 2].dir === want) return false;
  f.walled = true; f.wallT = 1; f.wallDir = dir; f.vx = f.vy = 0; f.airActed = false; f.buffer = null;
  ev.push({ type: 'jump', who, wall: { x: dir > 0 ? MIN_X : MAX_X, y: f.y - 60 + C.GROUND_Y, dir } });
  return true;
}
/** 離場邊多近、離地多高才能蹬牆 */
const WALL_NEAR = 8, WALL_LOW = 16;

function faceOpponent(f: FighterState, foe: FighterState): void {
  const want: 1 | -1 = foe.x === f.x ? f.facing : foe.x > f.x ? 1 : -1;
  if (want !== f.facing) { f.facing = want; clearInput(f); turnCharge(f); }
}

function updatePhysics(f: FighterState, foe: FighterState, who: 0 | 1, ev: SimEvent[]): void {
  if (f.state === 'attack' && f.move) {
    const m = moveOf(f.char, f.move);
    if (m.rush && foe.state !== 'thrown') settle(f, m.rush);
    if (m.fly) {
      const dir = toDir(f.prevMask, 1), v = m.fly.speed * (f.surge ? CHARS[f.char].surge?.haste ?? 1 : 1), dx = ((dir - 1) % 3) - 1, dy = 1 - Math.floor((dir - 1) / 3), k = dx && dy ? Math.SQRT1_2 : 1;
      f.x += dx * v * k; f.y = clamp(f.y + dy * v * k, m.fly.high, m.fly.low); f.vx = f.vy = 0;
      if (foe.x !== f.x) f.facing = foe.x > f.x ? 1 : -1;
      return;
    }
    if (m.stance !== 'air') {
      let dx = 0;
      // 單段招接觸後停止前移，避免穿過被擊飛的對手
      const contacted = m.hits.length === 1 && f.segHit !== 0;
      if (m.motion && !contacted && f.moveT >= m.motion.from && f.moveT <= m.motion.to) {
        dx = (m.motion.dx / (m.motion.to - m.motion.from + 1)) * f.facing;
        // 突進抓第一擊的招式停在對手面前，不會從浮空的對手腳下穿過
        if (m.lockTo || m.dash || (m.front && foe.state === 'airhit')) dx = f.facing * Math.min(Math.abs(dx), Math.max(0, (foe.x - f.x) * f.facing - 42));
        else if (m.near && (foe.x - f.x) * f.facing > 0) dx = f.facing * Math.min(Math.abs(dx), Math.max(0, (foe.x - f.x) * f.facing - m.near));
      }
      if (m.takeoff && f.moveT >= m.takeoff.from) { const u = (f.moveT - m.takeoff.from) / (m.startup + 1 - m.takeoff.from); f.y = Math.min(-0.01, -m.takeoff.height * u * u * (3 - 2 * u)); }
      if (m.lift) {
        const { from, to, height } = m.relift && f.moveT >= m.relift.from ? m.relift : m.lift;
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
  const leap = f.state === 'attack' && f.move ? moveOf(f.char, f.move).leap : undefined;
  if (leap) {
    if (f.moveT < leap.at) f.vx = f.vy = 0;
    else if (f.moveT === leap.at || leap.straight) { f.vx = (f.segHit ? 0.6 : leap.vx) * f.facing; f.vy = leap.vy; }
  }
  if (f.y < 0 || f.vy < 0) {
    const g = f.state === 'attack' && f.move ? moveOf(f.char, f.move).glide : undefined;
    if (g && f.moveT >= g.from && f.moveT <= g.to) {
      // 空中旋踢：水平等速滑行，升降都減緩；每次離地只能用一次，不會重置跳躍
      f.vx = g.vx * f.facing; f.vy = f.vy * 0.8 + C.GRAVITY * g.gravity - C.GRAVITY;
    } else if (g && f.moveT === g.to + 1) f.vx = 1.2 * f.facing;
    const room = (foe.x - f.x) * f.facing;
    const steer = f.state === 'attack' && f.move ? moveOf(f.char, f.move).steer : undefined; if (steer) { const d = toDir(f.prevMask, 1) % 3; f.vx = steer * (d === 1 ? -1 : d === 0 ? 1 : 0); }
    f.x += leap?.near !== undefined && room > 0 ? f.facing * Math.min(Math.abs(f.vx), Math.max(0, room - leap.near)) : f.vx;
    f.y += f.vy;
    // 較重的角色自己下墜得快；被打飛時與其他人相同，連段才不會失準
    f.vy += C.GRAVITY * (f.vy > 0 && f.state !== 'airhit' && f.state !== 'ko' ? CHARS[f.char].fall ?? 1 : 1);
    if (f.wall && f.state === 'airhit' && (f.x <= MIN_X || f.x >= MAX_X)) {
      f.x = clamp(f.x, MIN_X, MAX_X); f.y = Math.min(f.y, -1); f.vx = (f.x <= MIN_X ? 1 : -1) * C.BOUNCE.vx; f.vy = C.BOUNCE.vy;
      f.wall = false; f.bounced = true; f.juggle = C.BOUNCE.juggle;
      ev.push({ type: 'bounce', who, x: f.x, y: f.y - 80 + C.GROUND_Y });
    }
    if (f.y >= 0 && f.floor && f.state === 'airhit') {
      // 砸地反彈：彈起後還能再追打一次，每套連段只會彈一次
      f.y = -0.01; f.vx = Math.sign(f.vx) * C.FLOOR.vx; f.vy = C.FLOOR.vy; f.floor = false; f.bounced = true; f.juggle = C.FLOOR.juggle;
      ev.push({ type: 'bounce', who, x: f.x, y: C.GROUND_Y, floor: true });
    }
    if (f.y >= 0) {
      f.y = 0; f.vy = 0; f.vx = 0; f.wall = false;
      if (f.state === 'airhit') { setState(f, 'down'); ev.push({ type: 'down', who }); }
      else if (f.state === 'ko') { f.t = 1000; ev.push({ type: 'down', who }); }
      else if (f.state === 'attack' && moveOf(f.char, f.move!).landTo) {
        // 落地後接地面動作：出招編號不變，同一次出招不會重複命中
        f.move = moveOf(f.char, f.move!).landTo!; f.moveT = 1; f.t = 0;
        ev.push({ type: 'land', who });
      } else {
        f.landLag = f.state === 'attack' ? moveOf(f.char, f.move!).landLag ?? C.LAND_ATTACK_TICKS : C.LAND_TICKS;
        if (f.jolt) { if (f.state === 'attack') f.landLag += f.jolt; delete f.jolt; }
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

/** 側身突進中：飛行物直接穿過去 */
const shotproof = (f: FighterState): boolean => { const q = f.state === 'attack' && f.move ? moveOf(f.char, f.move).shotproof : undefined; return !!q && f.moveT >= q.from && f.moveT <= q.to; };

/** 攻擊框特別長的招式，擺出防禦姿勢的距離也要跟著加長 */
const wide = (f: FighterState): number => { const m = f.move ? moveOf(f.char, f.move) : null, b = m?.box; if (m?.surf) return m.surf.gap + m.surf.cell * Math.max(...m.surf.size) + m.surf.push * m.surf.life; return b && b[2] > 150 ? b[0] + b[2] : 0; };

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

interface Contact { atk: 0 | 1; m: MoveDef; seg: number; x: number; y: number; guarded: boolean; parried: boolean; counter: boolean; /** 刀刃在這一步內碰到的時間比例 */ u?: number }
type Strike = ReturnType<typeof strikeOf>;

/** 浪碰到對手：與刀刃共用同一段，先碰到的算，每段只算一次 */
function findSurf(s: MatchState, atk: 0 | 1, m: MoveDef): Contact | null {
  const a = s.f[atk], d = s.f[1 - atk]; if (d.state === 'airhit' && d.juggleBy !== a.attackId && d.juggle <= 0) return null;
  for (const q of surfOf(a)) if (q.box) for (const h of hurtBoxes(d)) if (overlaps(q.box, h)) { const i = intersection(q.box, h); return { atk, m, seg: q.seg, guarded: guards(d, a.x, m), parried: parries(d, a.x, m), counter: false, x: i.x + i.w / 2, y: i.y + i.h / 2 }; }
  return null;
}

/** 超必殺中朱羽突襲的半徑 */
const HAWK = 30;
function findContact(s: MatchState, atk: 0 | 1, dx: number, strike: Strike = null): Contact | null {
  const a = s.f[atk], d = s.f[1 - atk];
  if (a.state !== 'attack' || !a.move || invulnerable(d)) return null;
  const m = moveOf(a.char, a.move);
  const seg = activeSegment(m, a.moveT), surf = m.surf && findSurf(s, atk, m);
  if (seg < 0 || (a.segHit & (1 << seg)) || (m.hop && a.vy < 0)) return surf ?? null;
  if (d.state === 'airhit' && d.juggleBy !== a.attackId && d.juggle <= 0) return null;
  const facts = { atk, m, seg, guarded: guards(d, a.x, m), parried: parries(d, a.x, m), counter: !!m.counter && d.state === 'attack' };
  if (m.hits[seg].bird) { const p = birdTouches(a, d, HAWK); return p ? { ...facts, ...p } : surf ?? null; }
  // 兵器招式只看刀刃，不看攻擊框。長兵器另以該段的局部框代表柄身：貼身、或刀身被遮住時由它補上
  if (m.blade && weaponOf(a) && !m.hits[seg].wide) { const p = strike && sweepHits(strike.sweep, weaponOf(a)!.radius, hurtBoxes(d)); if (p) return { ...facts, ...p }; if (!m.hits[seg].box) return surf ?? null; }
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
  if (!best) return surf ?? null;
  return { ...facts, x: best.x, y: best.y };
}

/** 武器互動接續的反應動作：不算新的出招，也不觸發出招事件 */
function react(s: MatchState, who: 0 | 1, id: string, span: number): void {
  const f = s.f[who]; endAttack(f); setState(f, 'attack');
  f.move = id; f.moveT = 1; f.span = span; f.emitted = true; f.buffer = null; f.pend = null; f.vx = 0; f.raw = 0; f.gained = false; f.chainBase = -1; f.attackId = s.nextAttackId++;
  if (f.power) delete f.power;
}
/** 被彈開的攻方：這一段作廢並露出破綻；在空中則失去這次空中攻擊 */
function stagger(f: FighterState, stun: number): void {
  endAttack(f); f.buffer = null; f.vx = 0;
  if (f.y === 0) { setState(f, 'hitstun'); f.stun = stun; f.hitLow = false; f.crouching = false; } else { setState(f, 'air'); f.airActed = true; f.vy = Math.max(0, f.vy); }
}
/** 刀刃互動依序判定：精準彈刀、武器碰撞，剩下的才進入防禦與受擊。同一步內先碰到身體的攻擊照常成立 */
function crossSteel(s: MatchState, contacts: Contact[], strikes: readonly [Strike, Strike], ev: SimEvent[]): Contact[] {
  let left = contacts;
  for (const who of [0, 1] as const) {
    const q = strikes[who], a = s.f[who], d = s.f[1 - who], dw = (1 - who) as 0 | 1, m = d.state === 'attack' && d.move ? moveOf(d.char, d.move) : null;
    if (!q || q.m.kind !== 'normal' || !m?.deflect || d.segHit || activeSegment(m, d.moveT) < 0 || (a.x - d.x) * d.facing < 0) continue;
    const mine = edgeNow(d), at = left.find((c) => c.atk === who) ?? (mine && sweepMeets(q.sweep, q.sweep.map(({ u }) => ({ u, e: mine })), weaponOf(a)!.radius + weaponOf(d)!.radius));
    if (!at) continue;
    left = left.filter((c) => c.atk !== who); stagger(a, m.deflect.stun); gain(d, C.METER.hitNormal); react(s, dw, m.deflect.win, totalTicks(moveOf(d.char, m.deflect.win)));
    s.hitstop = Math.max(s.hitstop, C.PARRY_STOP); ev.push({ type: 'parry', who: dw, x: at.x, y: at.y + C.GROUND_Y, blade: true });
    return left;
  }
  const [p, q] = strikes; if (!p || !q || p.m.kind === 'super' || q.m.kind === 'super') return left;
  const g = sweepMeets(p.sweep, q.sweep, weaponOf(s.f[0])!.radius + weaponOf(s.f[1])!.radius);
  if (!g || left.some((c) => c.u !== undefined && c.u < g.u)) return left;
  for (const who of [0, 1] as const) {
    const f = s.f[who], k = strikes[who]!, w = weaponOf(f)!; f.segHit |= 1 << k.seg;
    if (f.y === 0 && k.m.stance !== 'air' && k.m.hits.length === 1) react(s, who, w.clash.move, w.clash.ticks);
    s.hitstop = Math.max(s.hitstop, w.clash.stop);
  }
  for (const who of [0, 1] as const) setKnock(s.f[who], s.f[1 - who], weaponOf(s.f[who])!.clash.push);
  ev.push({ type: 'steel', kind: 'clash', who: 0, x: g.x, y: g.y + C.GROUND_Y });
  return left.filter((c) => c.m.blade === undefined);
}

let noGain = false;
const gain = (f: FighterState, n: number): void => {
  if (noGain) return;
  if (f.state === 'attack' && f.move && moveOf(f.char, f.move).kind === 'super') return;
  f.meter = clamp(f.meter + n, 0, C.MAX_METER);
};

/** 遠離 foe 的方向；飛行物改用飛行方向 shotDir。 */
const awayFrom = (f: FighterState, foe: FighterState): number => (f.x === foe.x ? -f.facing : Math.sign(f.x - foe.x));

function setKnock(f: FighterState, foe: FighterState, push: number, shotDir?: 1 | -1): void {
  const dir = shotDir ?? awayFrom(f, foe);
  push *= CHARS[f.char].sturdy ?? 1;
  const room = dir > 0 ? MAX_X - f.x : f.x - MIN_X;
  const own = Math.min(push, Math.max(0, room));
  f.knock = (own / C.KNOCK_TICKS) * dir; f.knockTicks = C.KNOCK_TICKS;
  // 飛行物離手後不會把發射者推回去
  if (push > own && !shotDir && !isAirborne(foe)) {
    foe.knock = -((push - own) / C.KNOCK_TICKS) * dir; foe.knockTicks = C.KNOCK_TICKS;
  }
}

/**
 * prior：計算連段修正用的先前連擊數，省略時為目前連擊數。
 * raw：同一招先前各段的原始傷害；設有 comboMin 的角色以累計值取整，各段相加恰為整招折減後的傷害
 */
function dealDamage(s: MatchState, atk: 0 | 1, base: number, prior?: number, raw = 0): number {
  const a = s.f[atk], d = s.f[1 - atk];
  d.comboHits++;
  // 以百分整數計算，避免浮點誤差影響向下取整
  const min = CHARS[a.char].comboMin, pct = Math.max(Math.round((min ?? C.COMBO_MIN) * 100), 100 - Math.round(C.COMBO_STEP * 100) * Math.min(prior ?? Infinity, d.comboHits - 1));
  const dmg = min === undefined ? Math.floor((base * pct) / 100) : Math.floor(((raw + base) * pct) / 100) - Math.floor((raw * pct) / 100);
  d.hp = Math.max(0, d.hp - dmg);
  d.comboDamage += dmg; d.lastDamage = dmg;
  a.maxCombo = Math.max(a.maxCombo, d.comboHits);
  return dmg;
}

function enterHit(f: FighterState, foe: FighterState, m: Pick<MoveDef, 'guard' | 'hitstun'>, push: number, knockdown: boolean, juggleId: number, shotDir?: 1 | -1, launch?: readonly [number, number], bounce = false): void {
  if (f.state === 'airhit' && f.juggleBy !== juggleId && f.juggle > 0) f.juggle--;
  f.wall = false; f.pend = null; f.wallT = 0; f.floor = false; resetWind(f);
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
    if (launch && !dead) { f.vx = dir * launch[0]; f.vy = launch[1]; f.wall = bounce && !f.bounced; }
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

/** 命中第一段後把雙方鎖進演出；沿用同一次出招的編號與折減 */
function lock(s: MatchState, who: 0 | 1, id: string, ev: SimEvent[]): void {
  const a = s.f[who], d = s.f[1 - who];
  if (moveOf(a.char, id).rush?.reel) a.haul = { gap: Math.abs(d.x - a.x), lift: -d.y };
  a.move = id; a.moveT = 1; a.segHit = 0; a.follow = 0; a.cancelTicks = 0; a.vx = 0; a.knockTicks = 0;
  resetWind(d); setState(d, 'thrown'); d.throwPose = 'recoil'; d.vx = d.vy = 0; d.knockTicks = 0; d.stun = 0; d.wall = false;
  ev.push({ type: 'lock', who });
}

/** 接觸後才開放派生；接觸前預先按下的腳鍵不算，完整的超必殺指令保留 */
function openFollow(a: FighterState, m: MoveDef): void {
  if (!m.follow || a.state !== 'attack' || a.move !== m.id) return;
  a.follow = m.follow.ticks; a.pend = null;
  if (!a.buffer?.super) a.buffer = null;
}

/** 起手抗擊：時限內、還沒用過，而且打來的是普通攻擊 */
function soaks(d: FighterState, m: MoveDef): boolean {
  const q = d.state === 'attack' && d.move ? moveOf(d.char, d.move) : undefined, n = q?.armor;
  // 爆氣中的重攻擊：起手只扛一次輕、中攻擊
  if (q?.heavy && d.power && CHARS[d.char].surge?.armor && m.kind === 'normal' && !/H[PK]$/.test(m.command) && d.moveT <= q.startup && d.armored !== d.attackId) return true;
  return n !== undefined && m.kind === 'normal' && d.moveT <= n && d.armored !== d.attackId;
}

function applyContacts(s: MatchState, contacts: Contact[], ev: SimEvent[]): void {
  for (const c of contacts) {
    const who = c.atk, dw = (1 - c.atk) as 0 | 1;
    const a = s.f[who], d = s.f[dw];
    const h = c.m.hits[c.seg];
    const heavy = c.m.kind !== 'normal' || c.m.hitstop >= 7;
    // 相打時攻方可能已被打斷，招式資料使用快照 c.m
    if (a.state === 'attack') a.segHit |= 1 << c.seg;
    const isSuper = c.m.kind === 'super', harm = a.power ? Math.round(h.damage * a.power) : h.damage, stop = h.stop ?? c.m.hitstop;
    // 每招只折減一次、只獲得一次能量的角色；EX 本身不回能量
    const whole = CHARS[a.char].comboMin !== undefined, earn = !isSuper && !(whole && (a.gained || c.m.cost)), first = !(whole && a.gained);
    const raw = whole ? a.raw : 0;
    if (whole && a.state === 'attack' && a.move === c.m.id) { a.gained = true; a.raw += harm; }
    // 同一步已被別的攻擊打中時，招架與破防都不成立
    if (c.parried && d.state === 'attack') { riposte(s, dw, c, ev); continue; }
    if (c.guarded && (c.m.crush || (c.m.hold?.crush && a.charge >= c.m.hold.max))) {
      // 破防：這一擊不扣血，守方長時間站著不能動
      gain(a, C.METER.blocked);
      endAttack(d); d.buffer = null; d.guarding = false; d.hitLow = false; d.crouching = false;
      setState(d, 'hitstun'); d.stun = C.CRUSH_TICKS; d.vx = 0; setKnock(d, a, 8);
      s.hitstop = Math.max(s.hitstop, stop + 4);
      ev.push({ type: 'crush', attacker: who, x: c.x, y: c.y + C.GROUND_Y });
      continue;
    }
    if (c.guarded) {
      const rate = C.CHIP_RATE * (a.power ? CHARS[a.char].surge?.chip ?? 1 : 1), chip = c.m.kind === 'normal' ? 0 : Math.min(Math.floor((raw + harm) * rate) - Math.floor(raw * rate), Math.max(0, d.hp - 1));
      d.hp -= chip;
      if (earn) gain(a, C.METER.blocked);
      if (first) gain(d, C.METER.guard);
      d.crouching = (d.prevMask & Btn.D) !== 0;
      setState(d, 'blockstun'); d.stun = c.m.blockstun; d.vx = 0;
      setKnock(d, a, h.push);
      openFollow(a, c.m);
      ev.push({ type: 'block', attacker: who, x: c.x, y: c.y + C.GROUND_Y, heavy, chip, move: c.m.id });
      const w = c.m.heavy && a.state === 'attack' && a.move === c.m.id ? weaponOf(a) : undefined;
      if (w) { if (a.y < 0) a.jolt = w.recoil.extra; else react(s, who, w.recoil.move, totalTicks(c.m) - a.moveT + w.recoil.extra); ev.push({ type: 'steel', kind: 'recoil', who, x: c.x, y: c.y + C.GROUND_Y }); }
    } else {
      // 超必殺的各段不互相折減，只依施放前的連段折減
      if ((isSuper || whole) && a.chainBase < 0) a.chainBase = d.comboHits;
      const tough = soaks(d, c.m), grounded = !isAirborne(d), dmg = dealDamage(s, who, Math.round(harm * power(a, d, c.m, c.counter)), isSuper || whole ? a.chainBase : undefined, raw);
      if (earn) gain(a, c.m.kind === 'normal' ? C.METER.hitNormal : C.METER.hitSpecial);
      if (first) gain(d, C.METER.hurt);
      if (tough && d.hp > 0) {
        // 抗擊：扣血但不中斷，每次出招只吸收一次；不算進連段
        d.armored = d.attackId; d.comboHits = 0; d.comboDamage = 0;
        if (a.state === 'attack' && a.cancelTicks === 0) a.cancelTicks = CHARS[a.char].cancelWindow ?? C.CANCEL_WINDOW;
        ev.push({ type: 'hit', attacker: who, x: c.x, y: c.y + C.GROUND_Y, damage: dmg, heavy, move: c.m.id, last: c.seg === c.m.hits.length - 1, combo: 1, ko: false, armor: true });
        s.hitstop = Math.max(s.hitstop, stop); continue;
      }
      enterHit(d, a, c.m, h.push, h.knockdown || c.counter, a.attackId, undefined, h.launch, c.m.bounce);
      if (h.stand) d.crouching = false;
      if (h.juggle && d.state === 'airhit' && !d.bounced) { d.bounced = true; d.juggle = h.juggle; }
      if (h.draw && d.state === 'airhit' && d.hp > 0) d.vx = (a.x + h.draw.at * a.facing - d.x) / h.draw.ticks;
      if (c.m.slam && d.state === 'airhit' && !d.bounced && d.hp > 0) d.floor = true;
      openFollow(a, c.m);
      if (c.m.stomp && a.state === 'attack' && a.move === c.m.id) { a.follow = c.m.stomp.ticks; a.buffer = null; a.pend = null; }
      if (c.m.lockTo && d.hp > 0 && a.state === 'attack' && a.move === c.m.id) lock(s, who, c.m.lockTo, ev);
      if (c.m.pull && grounded && d.state === 'hitstun') reel(a, d, c.m.pull);
      if (a.state === 'attack' && (a.cancelTicks === 0 || cancelsOf(a.char)[c.m.id]?.supers)) a.cancelTicks = CHARS[a.char].cancelWindow ?? C.CANCEL_WINDOW;
      ev.push({ type: 'hit', attacker: who, x: c.x, y: c.y + C.GROUND_Y, damage: dmg, heavy, move: c.m.id, last: c.seg === c.m.hits.length - 1, combo: d.comboHits, ko: d.hp <= 0, ...(c.counter && { counter: true }) });
      // 踩踏：向下踩中才反彈，之後可再出一次空中攻擊
      if (c.m.hop && a.state === 'attack' && a.move === c.m.id && a.y < 0 && a.hops < c.m.hop.max) {
        a.hops++; endAttack(a); setState(a, 'air'); a.airActed = false; a.vx = c.m.hop.vx * a.facing; a.vy = c.m.hop.vy;
        ev.push({ type: 'hop', who, x: c.x, y: c.y + C.GROUND_Y, count: a.hops });
      }
    }
    s.hitstop = Math.max(s.hitstop, stop);
  }
}

/** 不由拳腳直接造成的攻擊（飛行物、範圍型超必殺）的共同結算 */
interface Remote {
  owner: 0 | 1; target: 0 | 1; block: boolean; m: MoveDef; dir: 1 | -1; x: number; y: number;
  damage: number; chip: number; push: number; stun: number; stop: number; last: boolean;
  juggle: number; prior?: number; raw?: number; /** 同一顆飛行物的後續段：不再獲得能量 */ again?: boolean; launch?: readonly [number, number]; tag: { shot: ShotTag } | { area: AreaTag } | { bird: 1 | -1 };
}
function applyRemote(s: MatchState, e: Remote, ev: SimEvent[]): void {
  const a = s.f[e.owner], d = s.f[e.target], y = e.y + C.GROUND_Y, earn = e.m.kind !== 'super' && !e.again && !e.m.cost;
  // 同一步已被拳腳打中者不再算防禦
  if (e.block && canGuard(d)) {
    const chip = Math.min(e.chip, Math.max(0, d.hp - 1));
    d.hp -= chip;
    if (earn) gain(a, C.METER.blocked);
    if (!e.again) gain(d, C.METER.guard);
    d.crouching = (d.prevMask & Btn.D) !== 0;
    setState(d, 'blockstun'); d.stun = e.stun; d.vx = 0;
    setKnock(d, a, e.push, e.dir);
    ev.push({ type: 'block', attacker: e.owner, x: e.x, y, heavy: true, chip, move: e.m.id, ...e.tag });
  } else {
    const dmg = dealDamage(s, e.owner, e.damage, e.prior, e.raw);
    if (earn) gain(a, C.METER.hitSpecial);
    if (!e.again) gain(d, C.METER.hurt);
    enterHit(d, a, { guard: e.m.guard, hitstun: e.stun }, e.push, !!e.launch, e.juggle, e.dir, e.launch);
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
    if (e.type === 'hit' && parries(d, d.x - q.dir, moveOf(s.f[e.owner].char, q.move))) { riposte(s, e.target, e, ev, true); s.shots = s.shots.filter((x) => x.atk === undefined || x.atk !== q.atk); continue; }
    const m = moveOf(s.f[e.owner].char, q.move);
    if (e.seg !== undefined) {
      // 多段飛行物：整顆只折減一次、只給一次能量，尾段補足取整差額
      const h = m.hits[e.seg], harm = q.rate ? Math.round(h.damage * q.rate) : h.damage, raw = q.raw ?? 0, prior = q.base ?? d.comboHits, rest = s.shots.find((x) => x.atk === q.atk);
      if (rest) { rest.base = prior; rest.raw = raw + harm; }
      applyRemote(s, { owner: e.owner, target: e.target, block: e.type === 'block', m, dir: q.dir, x: e.x, y: e.y, damage: harm, chip: Math.floor((raw + harm) * C.CHIP_RATE) - Math.floor(raw * C.CHIP_RATE), push: Math.abs(e.push), stun: e.stun, stop: h.stop ?? m.hitstop, last: e.seg === m.hits.length - 1, juggle: q.atk ?? 0, prior, raw, again: q.base !== undefined, launch: h.launch, tag: { shot: { kind: q.kind, dir: q.dir } } }, ev);
      if (h.juggle && d.state === 'airhit' && !d.bounced) { d.bounced = true; d.juggle = h.juggle; }
      continue;
    }
    applyRemote(s, { owner: e.owner, target: e.target, block: e.type === 'block', m, dir: q.dir, x: e.x, y: e.y, damage: q.rate ? Math.round(m.hits[0].damage * q.rate) : m.hits[0].damage, chip: q.rate ? Math.round(e.damage * q.rate) : e.damage, push: Math.abs(e.push), stun: e.stun, stop: m.hitstop, last: true, juggle: 0, tag: { shot: { kind: q.kind, dir: q.dir } } }, ev);
  }
}
function applyBirds(s: MatchState, hits: BirdHit[], ev: SimEvent[]): void {
  for (const { who, job: j, seg, x, y, dir } of hits) {
    const a = s.f[who], d = s.f[1 - who], m = moveOf(a.char, j.move), h = m.hits[seg], harm = Math.round(h.damage * j.rate), block = guards(d, d.x - dir, m), again = j.base >= 0, raw = j.raw, prior = again ? j.base : d.comboHits;
    j.base = prior; j.raw = raw + harm;
    applyRemote(s, { owner: who, target: (1 - who) as 0 | 1, block, m, dir, x, y, damage: harm, chip: Math.floor((raw + harm) * C.CHIP_RATE) - Math.floor(raw * C.CHIP_RATE), push: h.push, stun: block ? m.blockstun : m.hitstun, stop: h.stop ?? m.hitstop, last: seg === m.hits.length - 1, juggle: j.atk, prior, raw, again, launch: h.launch, tag: { bird: dir } }, ev);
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
  noGain = !!s.cfg.noGain;
  // 依各自的角色換成有效按鍵；之後的歷史、指令與防禦判定都只看有效按鍵
  p1 = effectiveMask(s.f[0].char, p1); p2 = effectiveMask(s.f[1].char, p2);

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

  const prevX: [number, number] = [s.f[0].x, s.f[1].x], prevY: [number, number] = [s.f[0].y, s.f[1].y];
  updatePhysics(s.f[0], s.f[1], 0, ev); updatePhysics(s.f[1], s.f[0], 1, ev);
  resolveSpace(s, prevX);
  if (s.f[0].bird || s.f[1].bird) moveBirds(s, ev);
  if (s.f[0].hammer || s.f[1].hammer) moveHammers(s, ev);

  // 收招時已在空中交換位置者，回到中立才轉身（面向於攻擊中鎖定）
  s.f.forEach((f, i) => {
    const foe = s.f[1 - i];
    const back = toDir(f.prevMask, f.facing) % 3 === 1;
    const incoming = s.shots.some((q) => q.owner !== i && (f.x - q.x) * q.dir > -20 && Math.abs(f.x - q.x) < 130)
      || s.casts.some((c) => c.owner !== i && threatens(c, f.x)) || birdThreat(foe, f.x);
    f.guarding = control && canGuard(f) && back && (incoming || (foe.state === 'attack' && Math.abs(foe.x - f.x) < Math.max(130, wide(foe))));
  });

  if (s.phase === 'fight') {
    const strikes = [strikeOf(s.f[0], prevX[0], prevY[0]), strikeOf(s.f[1], prevX[1], prevY[1])] as const;
    let contacts = ([0, 1] as const)
      .map((i) => findContact(s, i, s.f[i].x - prevX[i], strikes[i]))
      .filter((c): c is Contact => c !== null);
    // 鐵扇反射：有效期內只反射一顆，之後歸反射者所有
    s.f.forEach((f, i) => {
      const who = i as 0 | 1, m = f.state === 'attack' && f.move ? moveOf(f.char, f.move) : null;
      // 架式本身帶刀刃時，斬擊用掉的段與反射各記各的，一次出招仍只反射一顆
      if (!m?.reflect || (m.blade ? f.emitted : f.segHit) || activeSegment(m, f.moveT) < 0) return;
      const q = s.shots.find((x) => canReflect(x, who, f.x, f.facing, m.reflect!));
      if (!q) return;
      if (m.blade) f.emitted = true; else f.segHit = 1;
      reflect(q, who, m.rate); gain(f, C.METER.hitNormal); s.hitstop = Math.max(s.hitstop, 6);
      ev.push({ type: 'reflect', who, x: q.x, y: q.y + C.GROUND_Y, kind: q.kind });
    });
    // 狂輪與火焰：有效期內抵消前方的普通飛行物
    s.f.forEach((f, i) => {
      const who = i as 0 | 1, m = f.state === 'attack' && f.move ? moveOf(f.char, f.move) : null, q = m?.quench; if (!m || !q || activeSegment(m, f.moveT) < 0 || (q.once && f.emitted)) return;
      const hit = s.shots.filter((x) => canReflect(x, who, f.x, f.facing, q.reach * (m.chain && f.power ? CHARS[f.char].surge?.chain ?? 1 : 1))).slice(0, q.once ? 1 : undefined); if (!hit.length) return;
      if (q.once) f.emitted = true;
      s.shots = s.shots.filter((x) => !hit.includes(x)); for (const x of hit) ev.push({ type: 'chain', who, on: 'quench', x: x.x, y: x.y + C.GROUND_Y });
    });
    const shotHits = advanceShots(s, (q, m) => {
      const id = (1 - q.owner) as 0 | 1, d = s.f[id];
      // 防禦依來波方向判定；被打飛中的對手不能再被追打，與一般招式相同
      return { id, hp: d.hp, boxes: hurtBoxes(d), blocking: guards(d, d.x - q.dir, m), invulnerable: invulnerable(d) || shotproof(d) || (d.state === 'airhit' && !(q.atk !== undefined && (d.juggleBy === q.atk || d.juggle > 0))) };
    }, ev);
    // 朱羽：先各自取得這一步的接觸，再一起結算；被打斷時攜行中的主人一起分離
    const flock = s.f[0].bird || s.f[1].bird, birds = flock ? birdHits(s, (d, j) => !(d.state === 'airhit' && d.juggleBy !== j.atk && d.juggle <= 0)) : [];
    if (flock) for (const who of birdInterrupts(s, prevX, prevY, shotCore, ev)) { const f = s.f[who]; if (f.state === 'attack' && moveOf(f.char, f.move!).fly) dropOff(f); }
    const castHits = runCasts(s, (c, m) => {
      const id = (1 - c.owner) as 0 | 1, d = s.f[id];
      return { id, hp: d.hp, boxes: hurtBoxes(d), blocking: guards(d, d.x - c.dir, m), invulnerable: invulnerable(d) || (d.state === 'airhit' && d.juggleBy !== c.attackId) };
    }, ev);
    if (strikes[0] || strikes[1]) contacts = crossSteel(s, contacts, strikes, ev);
    if (contacts.length) applyContacts(s, contacts, ev);
    if (shotHits.length) applyShots(s, shotHits, ev);
    if (castHits.length) applyCasts(s, castHits, ev);
    if (birds.length) applyBirds(s, birds, ev);
    runThrows(s, ev, (who, base, x, back) => {
      const damage = dealDamage(s, who, base, 0), d = s.f[1 - who];
      gain(s.f[who], C.METER.hitNormal); gain(d, C.METER.hurt);
      s.hitstop = Math.max(s.hitstop, C.THROW_HITSTOP);
      ev.push({ type: 'slam', attacker: who, x, damage, back, ko: d.hp <= 0 });
    });
    runAirThrows(s, ev, (who, id) => {
      const a = s.f[who], d = s.f[1 - who]; if (a.sonic) a.sonic.base = -a.y; else a.lockY = -a.y; a.vy = 0; a.chainBase = d.comboHits; a.raw = 0;
      gain(a, C.METER.hitNormal); gain(d, C.METER.hurt); lock(s, who, id, ev); d.buffer = null; d.move = null; d.moveT = 0;
    });
    runRush(s, (who, id, i) => {
      const a = s.f[who], d = s.f[1 - who], m = moveOf(a.char, id), base = m.rush!.damage[i], n = a.power ? Math.round(base * a.power) : base, last = i === m.rush!.damage.length - 1, dmg = dealDamage(s, who, n, a.chainBase, a.raw);
      a.raw += n; s.hitstop = Math.max(s.hitstop, last ? 14 : i === m.rush!.damage.length - 2 ? 8 : 3);
      ev.push({ type: 'hit', attacker: who, x: d.x - a.facing * 8, y: d.y - (last ? 30 : 88) + C.GROUND_Y, damage: dmg, heavy: true, move: id, last, combo: d.comboHits, ko: d.hp <= 0 });
      if (d.hp <= 0 && !last) enterHit(d, a, m, 0, true, a.attackId);
      else if (last && !m.rush!.blast) ev.push({ type: 'down', who: (1 - who) as 0 | 1 });
    });
    dropInterrupted(s); cutHammers(s, ev);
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
    if (f.pend) f.pend = null;
    if (won && s.phaseT > 50 && f.y === 0 && f.state === 'idle') setState(f, 'win');
  });
  if (s.phaseT >= C.ROUND_END_TICKS) {
    const w = s.wins[0] >= C.WINS_NEEDED ? 0 : s.wins[1] >= C.WINS_NEEDED ? 1 : null;
    if (w !== null) { s.phase = 'matchEnd'; s.phaseT = 0; s.winner = w; ev.push({ type: 'matchEnd', winner: w }); }
    else { if (s.result !== 'draw') s.round++; resetRound(s); }
  }
  return { state: s, events: ev };
}
