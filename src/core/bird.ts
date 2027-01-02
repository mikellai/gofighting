import { STAGE_MARGIN, STAGE_W } from '../data/constants';
import { CHARS, moveOf } from '../data/moves';
import { hitBox, activeSegment, hurtBoxes } from './boxes';
import { castBoxes } from './casts';
import { rushOf } from './rush';
import { pickCell, strikeOf, sweepHits, weaponOf } from './weapon';
import type { BirdDef, BirdJob, BirdMode, BirdState, FighterState, MatchState, MoveDef, SimEvent, WorldRect } from './types';

/**
 * 隨身飛鷹。每位主人各有一隻，狀態都在自己的 FighterState.bird；位置只在這裡更新，畫面直接讀取。
 * 平時跟在後上方；離手突擊的路線在發令時鎖定，途中不追蹤；抓住主人時由手腕反推位置，兩者只有一個權威座標。
 * 打擊停頓與超必殺停頓時整個模擬不前進，飛鷹也跟著定格。
 */
export const birdDef = (f: FighterState): BirdDef | undefined => CHARS[f.char].bird;
const HOME = { back: 34, up: 150, top: -186 } as const;
const home = (f: FighterState): { x: number; y: number } => ({ x: f.x - HOME.back * f.facing, y: Math.max(HOME.top, f.y - HOME.up) });
export const newBird = (x: number, facing: 1 | -1): BirdState => ({ mode: 'idle', x: x - HOME.back * facing, y: -HOME.up, dir: facing, t: 0, aim: null, job: null, from: null });
/** 就緒：在身邊待命，可以接令 */
export const birdReady = (f: FighterState): boolean => f.bird?.mode === 'idle';

const N = 9;
/** 各動作每格停留幾步；只播一次的動作停在最後一格 */
const PACE: Readonly<Record<BirdMode, readonly [ticks: number, loop: boolean]>> = { idle: [6, true], fly: [3, true], glide: [5, true], dive: [2, false], attack: [2, false], return: [4, true], grab: [2, false], carry: [4, true], stun: [10, false], land: [3, false], perch: [10, true], super: [2, true] };
/** 目前的影格；判定、綁定與畫面共用 */
export function birdCel(b: Pick<BirdState, 'mode' | 't'>): number { const [n, loop] = PACE[b.mode], k = Math.floor(b.t / n); return loop ? k % N : Math.min(N - 1, k); }
/** 攻擊中心的世界座標 */
export function birdStrike(f: FighterState): { x: number; y: number } { const b = f.bird!, p = birdDef(f)!.points[b.mode][birdCel(b)][1]; return { x: b.x + p[0] * b.dir, y: b.y + p[1] }; }
/** 可被打斷的範圍：只有獨立突擊與攜行時才有 */
export function birdBody(f: FighterState): WorldRect | null { const b = f.bird, r = birdDef(f)?.body ?? 0; return b && (b.job || b.mode === 'carry') ? { x: b.x - r, y: b.y - r, w: r * 2, h: r * 2 } : null; }

const setMode = (b: BirdState, m: BirdMode): void => { if (b.mode !== m) { b.mode = m; b.t = 0; } };
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
/** 每步最多移動 max，靠近時減速 */
function steer(b: BirdState, x: number, y: number, max: number): void { const dx = x - b.x, dy = y - b.y, d = Math.hypot(dx, dy), k = d > 0 ? Math.min(1, Math.max(max * 0.25, Math.min(max, d * 0.5)) / d) : 0; b.x += dx * k; b.y += dy * k; }
function goHome(f: FighterState): void {
  const b = f.bird!, h = home(f), q = CHARS[f.char].surge?.bird;
  b.job = null; b.aim = null; setMode(b, 'return'); b.t = 0;
  b.from = { x: b.x, y: b.y, span: Math.round(clamp(Math.hypot(h.x - b.x, h.y - b.y) / 5.5, 18, 60) * (f.surge && q ? q.home : 1)) };
}

/** 抓握點：主人這一格的手腕；沒有綁定時為 null */
export function wristOf(f: FighterState): { x: number; y: number } | null {
  const q = birdDef(f); if (!q) return null;
  if (f.state === 'win') return f.t >= q.perch.at ? { x: f.x + q.perch.wrist[0] * f.facing, y: f.y + q.perch.wrist[1] } : null;
  if (f.state !== 'attack' || !f.move) return null;
  const m = moveOf(f.char, f.move), t = q.wrists[m.anim ?? m.id], r = rushOf(f); if (!t) return null;
  const p = r ? t.r[r.track.reduce((c, k) => (k[0] <= f.moveT ? k[1] : c), 0)] : pickCell(t, m, f.moveT);
  return p ? { x: f.x + p[0] * f.facing, y: f.y + p[1] } : null;
}
/** 爪子對準手腕，反推飛鷹的定位點 */
function bind(f: FighterState, w: { x: number; y: number }, mode: BirdMode): void {
  const b = f.bird!, soar = mode === 'carry' && b.mode !== 'carry'; setMode(b, mode); b.dir = f.facing; b.job = null; b.from = null;
  // 攜行由振翅到高處的那一格接起，與抓握動作的落差最小
  if (soar) b.t = PACE.carry[0] * 4;
  const c = birdDef(f)!.points[b.mode][birdCel(b)][0]; b.x = w.x - c[0] * b.dir; b.y = w.y - c[1];
}

/** 下令的瞬間記住對手的位置；離手之後不再更新 */
export function orderBird(f: FighterState, foe: FighterState, m: MoveDef): void { if (f.bird && m.escort === 'send') f.bird.aim = { x: foe.x, y: foe.y }; }
/** 攻擊中心相對定位點的位置，用來把路線的終點對到目標身上 */
const LEAD = { x: 30, y: 20 } as const;
function launch(f: FighterState, m: MoveDef): void {
  const b = f.bird!, q = birdDef(f)!, v = m.art!.ver, aim = b.aim ?? { x: f.x + 100 * f.facing, y: 0 }, far = aim.x - f.x, dir: 1 | -1 = far === 0 ? f.facing : far > 0 ? 1 : -1, s = f.surge ? CHARS[f.char].surge?.bird : undefined;
  const x = clamp(f.x + clamp(far, -q.reach[v], q.reach[v]), STAGE_MARGIN, STAGE_W - STAGE_MARGIN) - LEAD.x * dir, y = clamp(aim.y - 56, -150, -56) - LEAD.y;
  const P = { L: [x - 12 * dir, y - 112, 10, 11], M: [x - 96 * dir, y - 92, 9, 14], H: [f.x + 24 * dir, y - 26, 8, 0], EX: [x - 74 * dir, y - 66, 7, 9] }[v], x2 = v === 'H' ? Math.max(x * dir, (f.x + 90 * dir) * dir) * dir + 24 * dir : x + 10 * dir;
  b.aim = null; b.from = null; b.dir = dir; setMode(b, 'fly'); b.t = 0;
  b.job = { move: m.id, ver: v, atk: f.attackId, x0: b.x, y0: b.y, x1: P[0], y1: P[1], x2, y2: y, n1: P[2], n2: P[3] || Math.max(8, Math.round(Math.abs(x2 - P[0]) / 8)), t: 0, seg: 0, wait: 0, speed: s ? s.speed : 1, rate: s && v !== 'EX' ? s.damage : 1, base: -1, raw: 0 };
}
/** 命中後停在原地播完攻擊動作的步數 */
const REST = 12;
function runJob(f: FighterState, j: BirdJob): void {
  const b = f.bird!, hits = moveOf(f.char, j.move).hits.length;
  if (j.wait > 0) { j.wait--; return; }
  // 所有段都打完，或後續段落空
  if (j.seg > 0) { goHome(f); return; }
  j.t += j.speed;
  if (j.t < j.n1) { const u = j.t / j.n1, e = u * u * (3 - 2 * u); b.x = j.x0 + (j.x1 - j.x0) * e; b.y = j.y0 + (j.y1 - j.y0) * e; return; }
  const u = (j.t - j.n1) / j.n2;
  setMode(b, j.ver === 'EX' ? 'super' : j.ver === 'H' ? 'glide' : 'dive');
  b.x = clamp(j.x1 + (j.x2 - j.x1) * Math.min(1, u), 0, STAGE_W); b.y = j.y1 + (j.y2 - j.y1) * Math.min(1, j.ver === 'H' ? u * 2 : u);
  if (u >= 1 + 3 / j.n2 || (u >= 1 && hits === 0)) goHome(f);
}

/** 超必殺中的朱羽：vortex 先由前方突襲再繞著主人迴旋；rush 兩度穿過對手，其餘時間在上空盤旋 */
function escort(f: FighterState, foe: FighterState, m: MoveDef): void {
  const b = f.bird!, d = f.facing, k = f.moveT - m.startup, turn = (r: number, h: number, cx = f.x): void => { const a = f.moveT * 0.2; steer(b, cx + Math.cos(a) * r, f.y + h + Math.sin(a) * r * 0.35, 13); b.dir = -Math.sin(a) >= 0 ? 1 : -1; };
  setMode(b, 'super');
  if (m.escort === 'rush') {
    const t = f.moveT, x = foe.x, y = foe.y - 84;
    if (t <= 12) { steer(b, x - 26 * d, y, 22); b.dir = d; } else if (t <= 18) { steer(b, x + 70 * d, y - 20, 18); b.dir = d; } else if (t <= 24) { steer(b, x + 22 * d, y, 22); b.dir = d === 1 ? -1 : 1; }
    else if (t < 126) turn(46, -168, (f.x + foe.x) / 2); else { const w = f.x - 24 * d; steer(b, w, f.y - 150, 16); b.dir = d; }
    return;
  }
  if (!m.lockTo && k >= 1 && k <= m.hits[0].to && !(f.segHit & 1)) { steer(b, f.x + (26 + k * 13) * d, f.y - 76, 24); b.dir = d; return; }
  if (!m.lockTo && k < 1) { steer(b, f.x + 8 * d, f.y - 110, 16); b.dir = d; return; }
  turn(m.lockTo ? 40 : 62, m.lockTo ? -160 : -104);
}

/** 鎖定演出中改由手腕綁定的步數 */
const ESCORT_END = 160;
/** 依主人目前的動作推進一步；在雙方移動之後、判定之前呼叫 */
export function moveBirds(s: MatchState, ev: SimEvent[]): void {
  for (const who of [0, 1] as const) {
    const f = s.f[who], b = f.bird, q = birdDef(f); if (!b || !q) continue;
    b.t++;
    const m = f.state === 'attack' && f.move ? moveOf(f.char, f.move) : null, say = (on: 'launch' | 'grab' | 'drop' | 'ready'): void => { ev.push({ type: 'bird', who, on, x: b.x, y: b.y }); };
    if (b.mode === 'stun') { b.y = Math.min(-16, b.y + 1.1); if (b.t >= q.stun) goHome(f); continue; }
    // 勝利：飛到手腕旁落下，之後停在手上
    if (f.state === 'win') {
      const w = wristOf(f), c = q.points.land[N - 1][0];
      if (w) { bind(f, w, 'perch'); continue; }
      b.job = null; b.from = null; b.dir = f.facing; setMode(b, q.perch.at - f.t <= N * PACE.land[0] ? 'land' : 'fly');
      const left = Math.max(1, q.perch.at - f.t); b.x += (f.x + q.perch.wrist[0] * f.facing - c[0] * b.dir - b.x) / left; b.y += (f.y + q.perch.wrist[1] - c[1] - b.y) / left; continue;
    }
    if (b.job) { if (s.phase !== 'fight') goHome(f); else runJob(f, b.job); continue; }
    const w = wristOf(f);
    if (w) { const first = b.mode !== 'grab' && b.mode !== 'carry'; bind(f, w, m?.takeoff ? 'grab' : 'carry'); if (first) say('grab'); continue; }
    if (b.mode === 'carry' || (b.mode === 'grab' && !m?.takeoff)) { goHome(f); say('drop'); continue; }
    if (m?.escort === 'send' && b.aim && f.moveT === m.startup + 1 && s.phase === 'fight') { launch(f, m); say('launch'); continue; }
    if (m && (m.escort === 'rush' ? f.moveT < ESCORT_END : m.escort === 'vortex' && f.moveT <= m.startup + m.active)) { escort(f, s.f[1 - who], m); continue; }
    // 起飛前先靠到手腕上方，抓住的那一步才不會瞬移
    if (m?.takeoff && b.mode !== 'return') { const p = q.wrists[m.anim ?? m.id].s.find((c) => c) ?? [20, -100], c = q.points.grab[0][0], left = Math.max(1, grabAt(q, m) - f.moveT); setMode(b, 'fly'); b.dir = f.facing; b.x += (f.x + (p[0] - c[0]) * f.facing - b.x) / left; b.y += (p[1] - c[1] - b.y) / left; continue; }
    if (b.mode === 'return' && b.from) {
      const h = home(f), u = Math.min(1, b.t / b.from.span), e = u * u * (3 - 2 * u); b.dir = h.x === b.x ? b.dir : h.x > b.x ? 1 : -1;
      b.x = b.from.x + (h.x - b.from.x) * e; b.y = b.from.y + (h.y - b.from.y) * e;
      if (u >= 1) { b.from = null; setMode(b, 'idle'); b.dir = f.facing; say('ready'); }
      continue;
    }
    if (b.mode !== 'idle') { goHome(f); continue; }
    if (b.aim && m?.escort !== 'send') b.aim = null;
    const h = home(f); b.dir = f.facing; b.x += (h.x - b.x) * 0.14; b.y += (h.y - b.y) * 0.14;
  }
}
/** 起飛動作中抓住手腕的步數 */
const grabAt = (q: BirdDef, m: MoveDef): number => { const l = q.wrists[m.anim ?? m.id].s, i = l.findIndex((c) => c); return 1 + Math.ceil((i * m.startup) / l.length); };

const near = (b: WorldRect, x: number, y: number, r: number): boolean => Math.hypot(Math.max(0, b.x - x, x - b.x - b.w), Math.max(0, b.y - y, y - b.y - b.h)) <= r;
/** 朱羽的攻擊中心碰到對手的哪裡；r 省略時用突擊半徑 */
export function birdTouches(f: FighterState, foe: FighterState, r = birdDef(f)!.r): { x: number; y: number } | null {
  const p = birdStrike(f), boxes = hurtBoxes(foe).filter((h) => near(h, p.x, p.y, r)); if (!boxes.length) return null;
  const h = boxes[0]; return { x: clamp(p.x, h.x, h.x + h.w), y: clamp(p.y, h.y, h.y + h.h) };
}
export interface BirdHit { who: 0 | 1; job: BirdJob; seg: number; x: number; y: number; dir: 1 | -1 }
/** 獨立突擊這一步打中的段；每段只成立一次 */
export function birdHits(s: MatchState, open: (foe: FighterState, j: BirdJob) => boolean): BirdHit[] {
  const out: BirdHit[] = [];
  for (const who of [0, 1] as const) {
    const f = s.f[who], b = f.bird, j = b?.job, d = s.f[1 - who], q = birdDef(f); if (!b || !j || !q) continue;
    const n = moveOf(f.char, j.move).hits.length;
    if (j.seg >= n || j.wait > 0 || j.t < j.n1 || !open(d, j)) continue;
    const p = birdTouches(f, d, j.seg ? q.burst : q.r); if (!p) continue;
    out.push({ who, job: j, seg: j.seg, ...p, dir: b.dir }); j.seg++; j.wait = j.seg < n ? q.gap : REST; if (j.ver !== 'EX') setMode(b, 'attack');
  }
  return out;
}
/** 對手的有效攻擊或飛行物碰到飛鷹：中斷任務並暈眩。不消耗那一擊；攜行中的主人由呼叫端放下 */
export function birdInterrupts(s: MatchState, prevX: readonly [number, number], prevY: readonly [number, number], core: (q: MatchState['shots'][number]) => { x: number; y: number; rx: number }, ev: SimEvent[]): (0 | 1)[] {
  const out: (0 | 1)[] = [];
  for (const who of [0, 1] as const) {
    const f = s.f[who], body = birdBody(f); if (!body) continue;
    const o = (1 - who) as 0 | 1, a = s.f[o], m = a.state === 'attack' && a.move ? moveOf(a.char, a.move) : null, i = m ? activeSegment(m, a.moveT) : -1; let hit = false;
    if (m && i >= 0 && !(a.segHit & (1 << i))) {
      const k = strikeOf(a, prevX[o], prevY[o]), h = m.blade && weaponOf(a) ? null : hitBox(a);
      hit = k ? !!sweepHits(k.sweep, weaponOf(a)!.radius, [body]) : !!h && h.x < body.x + body.w && h.x + h.w > body.x && h.y < body.y + body.h && h.y + h.h > body.y;
    }
    hit ||= s.shots.some((p) => { if (p.owner === who) return false; const c = core(p); return near(body, c.x, c.y, c.rx); })
      || s.casts.some((c) => c.owner !== who && castBoxes(c).some((h) => h.x < body.x + body.w && h.x + h.w > body.x && h.y < body.y + body.h && h.y + h.h > body.y));
    if (!hit) continue;
    const b = f.bird!; b.job = null; b.from = null; setMode(b, 'stun'); b.t = 0; out.push(who); ev.push({ type: 'bird', who, on: 'stun', x: b.x, y: b.y });
  }
  return out;
}
/** 正朝 x 飛去、還沒打完的突擊；供防禦姿勢與電腦判斷 */
export const birdThreat = (f: FighterState, x: number): boolean => { const j = f.bird?.job; return !!j && j.seg < moveOf(f.char, j.move).hits.length && Math.abs(f.bird!.x - x) < 130 && Math.abs(j.x2 + LEAD.x * f.bird!.dir - x) < 90; };
