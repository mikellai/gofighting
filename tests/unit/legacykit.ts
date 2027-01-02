import { CpuPlayer, PLANS } from '../../src/ai/cpu';
import { inputOf } from '../../src/core/arts';
import { createMatch, step } from '../../src/core/sim';
import { Btn, type CharId, type InputMask, type MatchState } from '../../src/core/types';
import { CHARS, CHAR_IDS } from '../../src/data/moves';

/** 四鍵角色的回歸基準：只取改版前就有的欄位，之後新增的狀態不影響比對。 */
export const LEGACY: readonly CharId[] = CHAR_IDS.filter((c) => !['kenji', 'rin', 'rex', 'victor', 'luna', 'diego', 'nagi', 'akane', 'ganzo'].includes(c));
/** 固定對手：一律用仍是四鍵的角色，六鍵角色改版不會動到基準 */
const FOE: CharId = 'hayate';
type Mask = (m: InputMask, tick: number) => InputMask;

/** 32 位元 FNV-1a */
class Hash {
  private h = 0x811c9dc5;
  add(t: string): void { for (let i = 0; i < t.length; i++) { this.h ^= t.charCodeAt(i); this.h = Math.imul(this.h, 0x01000193); } }
  get hex(): string { return (this.h >>> 0).toString(16).padStart(8, '0'); }
}
const snap = (s: MatchState): string => `${s.phase}${s.hitstop},${s.freeze},${s.timer}|` + s.f.map((f) => [f.x.toFixed(4), f.y.toFixed(4), f.facing, f.hp, f.meter, f.state, f.stun, f.move, f.moveT, f.charge, f.comboHits, f.comboDamage, f.cancelTicks].join()).join('|')
  + s.shots.map((q) => `${q.owner}${q.kind}${q.x.toFixed(3)}`).join() + s.casts.map((c) => `${c.owner}${c.id}${c.t}`).join();

const run = (h: Hash, a: CharId, b: CharId, gap: number, keys: readonly InputMask[], remap: Mask, foe: InputMask, right: boolean): void => {
  const s = createMatch({ p1: a, p2: b, training: true, infiniteMeter: false });
  s.f[0].x = 384 + (right ? gap / 2 : -gap / 2); s.f[1].x = 384 + (right ? -gap / 2 : gap / 2);
  step(s, 0, 0); step(s, 0, 0);
  const flip = (m: InputMask): InputMask => right ? (m & ~(Btn.L | Btn.R)) | (m & Btn.L ? Btn.R : 0) | (m & Btn.R ? Btn.L : 0) : m;
  for (let i = 0; i < keys.length; i++) { const r = step(s, remap(flip(keys[i]), i), flip(foe)); h.add(snap(s)); for (const e of r.events) h.add(e.type + ('move' in e ? e.move : '') + ('damage' in e ? e.damage : '')); }
};
const hold = (m: InputMask, n: number): InputMask[] => Array<InputMask>(n).fill(m);
const DIR = [0, Btn.D | Btn.L, Btn.D, Btn.D | Btn.R, Btn.L, 0, Btn.R];

/** 站、蹲、跳各四鍵，加上每個方向指令 ×（命中、被擋）×（面向左右） */
export function commands(c: CharId, remap: Mask = (m) => m): string {
  const h = new Hash();
  for (const right of [false, true]) for (const foe of [0, Btn.R, Btn.R | Btn.D]) for (const b of ['LP', 'HP', 'LK', 'HK'] as const) {
    for (const gap of [45, 75]) { run(h, c, FOE, gap, [Btn[b], ...hold(0, 70)], remap, foe, right); run(h, c, FOE, gap, [Btn.D, Btn.D | Btn[b], ...hold(0, 70)], remap, foe, right); }
    run(h, c, FOE, 60, [Btn.U, ...hold(0, 28), Btn[b], ...hold(0, 50)], remap, foe, right);
    for (const m of [...CHARS[c].specials, ...CHARS[c].supers]) if (m.button === b) for (const held of [1, 30])
      run(h, c, FOE, 60, [...m.motion.flatMap((d, i, a) => (i === a.length - 1 ? [DIR[d], ...hold(DIR[d] | Btn[b], held)] : [DIR[d], DIR[d]])), ...hold(0, 110)], remap, foe, right);
  }
  // 摔技與連段
  run(h, c, FOE, 45, [Btn.LP | Btn.LK, ...hold(0, 160)], remap, 0, false); run(h, c, FOE, 45, [Btn.LP, 0, Btn.LK, ...hold(0, 160)], remap, 0, false);
  run(h, c, FOE, 40, [Btn.LP, ...hold(0, 6), Btn.HP, ...hold(0, 80)], remap, 0, false);
  return h.hex;
}

/** 固定種子的隨機按鍵：兩名舊角色對打 1500 步 */
export function fuzz(a: CharId, b: CharId, seed: number, remap: Mask = (m) => m): string {
  const h = new Hash(), s = createMatch({ p1: a, p2: b, training: true, infiniteMeter: true });
  let x = seed; const rnd = (n: number): number => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return Math.floor((x / 4294967296) * n); };
  const cur = [0, 0];
  for (let i = 0; i < 1500; i++) {
    for (const p of [0, 1]) if (rnd(3) === 0) cur[p] = rnd(16) | (rnd(3) === 0 ? 16 << rnd(4) : 0) | (rnd(9) === 0 ? 16 << rnd(4) : 0);
    step(s, remap(cur[0], i), remap(cur[1], i)); h.add(snap(s));
  }
  return h.hex;
}
/** 固定種子的電腦對戰一場 */
export function duel(a: CharId, b: CharId, seed: number): string {
  const h = new Hash(), s = createMatch({ p1: a, p2: b, training: false, infiniteMeter: false }), c = [new CpuPlayer(0, 'normal', seed), new CpuPlayer(1, 'normal', seed + 900)] as const;
  for (let i = 0; s.phase !== 'matchEnd' && i < 60_000; i++) { step(s, c[0].next(s), c[1].next(s)); if (i % 5 === 0) h.add(snap(s)); }
  return h.hex;
}
export const baseline = (): Record<string, string> => Object.fromEntries(LEGACY.flatMap((c, i) => {
  const d = LEGACY[(i + 1) % LEGACY.length];
  return [[`commands ${c}`, commands(c)], [`moves ${c}`, (() => { const h = new Hash(); h.add(JSON.stringify(CHARS[c])); return h.hex; })()], [`fuzz ${c} ${d}`, fuzz(c, d, 77 + i)], [`fuzz ${c} ${c}`, fuzz(c, c, 177 + i)], [`duel ${c} ${d}`, duel(c, d, 5 + i)]];
}));


/** KENJI、RIN、REX、VICTOR、LUNA、DIEGO、NAGI、AKANE 的回歸基準：六鍵普通技、全部指令技 ×（命中、站防、蹲防）×（面向左右）、隨機六鍵輸入、電腦對戰與招式資料。
 * fixtures/kenji6.json、rin6.json、rex6.json、victor6.json、luna6.json、diego6.json、nagi6.json 與 akane6.json 都是 GANZO 升級六鍵之前，用原本程式錄下的結果；對手一律用四鍵的 HAYATE 等人。 */
export function sixFuzz(a: CharId, b: CharId, seed: number): string {
  const h = new Hash(), s = createMatch({ p1: a, p2: b, training: true, infiniteMeter: true });
  let x = seed; const rnd = (n: number): number => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return Math.floor((x / 4294967296) * n); };
  const cur = [0, 0], btn = [Btn.LP, Btn.MP, Btn.HP, Btn.LK, Btn.MK, Btn.HK], cut = [Btn.S1, Btn.S2, Btn.S3, Btn.S4, Btn.CH, Btn.SP];
  for (let i = 0; i < 2500; i++) {
    for (const p of [0, 1]) if (rnd(4) === 0) cur[p] = rnd(16) | (rnd(3) === 0 ? btn[rnd(6)] : 0) | (rnd(5) === 0 ? btn[rnd(6)] | cut[rnd(6)] : 0) | (rnd(9) === 0 ? btn[rnd(6)] : 0);
    const r = step(s, cur[0], cur[1]); h.add(snap(s) + s.f.map((f) => `${f.boost}${f.juggle}`).join()); for (const e of r.events) h.add(e.type);
  }
  return h.hex;
}
function sixArts(me: CharId, id: string): string {
  const h = new Hash(), q = inputOf(me, id)!, bits = q.buttons.reduce((n, b) => n | Btn[b], 0);
  for (const right of [false, true]) for (const foe of [0, Btn.R, Btn.R | Btn.D]) for (const gap of [50, 90, 200]) for (const boost of [false, true]) for (const held of [1, 34, 75]) {
    const s = createMatch({ p1: me, p2: FOE, training: true, infiniteMeter: false }); s.f[0].x = 384 + (right ? gap / 2 : -gap / 2); s.f[1].x = 384 + (right ? -gap / 2 : gap / 2); step(s, 0, 0); s.f[0].boost = boost;
    const flip = (m: InputMask): InputMask => right ? (m & ~(Btn.L | Btn.R)) | (m & Btn.L ? Btn.R : 0) | (m & Btn.R ? Btn.L : 0) : m;
    const keys = [...q.motion.flatMap((d, i, a) => (i === a.length - 1 ? hold(DIR[d] | bits, held) : [DIR[d], DIR[d]])), ...hold(0, 150)];
    for (const k of keys) { const r = step(s, flip(k), flip(foe)); h.add(snap(s)); for (const e of r.events) h.add(e.type + ('move' in e ? e.move : '') + ('damage' in e ? e.damage : '')); }
  }
  return h.hex;
}
export function sixBaseline(me: 'kenji' | 'rin' | 'rex' | 'victor' | 'luna' | 'diego' | 'nagi' | 'akane'): Record<string, string> {
  const out: Record<string, string> = {}, h = new Hash(); h.add(JSON.stringify(CHARS[me])); out.data = h.hex; const p = new Hash(); p.add(JSON.stringify(PLANS[me])); out.plan = p.hex;
  for (const id of Object.keys(CHARS[me].moves)) if (inputOf(me, id) && !id.endsWith('+')) out[id] = sixArts(me, id);
  const n = new Hash(); for (const b of ['LP', 'MP', 'HP', 'LK', 'MK', 'HK'] as const) for (const right of [false, true]) for (const foe of [0, Btn.R, Btn.R | Btn.D]) for (const gap of [45, 75]) { run(n, me, FOE, gap, [Btn[b], ...hold(0, 70)], (m) => m, foe, right); run(n, me, FOE, gap, [Btn.D, Btn.D | Btn[b], ...hold(0, 70)], (m) => m, foe, right); run(n, me, FOE, gap, [Btn.U, ...hold(0, 28), Btn[b], ...hold(0, 50)], (m) => m, foe, right); }
  out.normals = n.hex;
  for (const [a, b, k] of [[me, me, 1], [me, 'hayate', 2], [me, 'sumire', 3], ['nera', me, 4], [me, me === 'kenji' ? 'rin' : 'kenji', 5]] as const) { out[`fuzz ${a} ${b}`] = sixFuzz(a, b, k); out[`duel ${a} ${b}`] = duel(a, b, k); }
  return out;
}
