import Phaser from 'phaser';
import { superSkill } from '../core/casts';
import type { SuperId } from '../core/supers.mjs';
import type { Cast, MatchState, SimEvent } from '../core/types';
import { GROUND_Y } from '../data/constants';
import { moveOf } from '../data/moves';
import { superTex } from '../services/assets';
import type { ChiView } from './chi';
import type { ScreenShake } from './shake';
import { bakeBits, bitCount, bitTex, BOLTS, livePipeline, RINGS, VFX } from './vfxtex';

const TAU = Math.PI * 2, rnd = Phaser.Math.FloatBetween, sat = (n: number): number => Math.max(0, Math.min(1, n));
/** 主色、深色、亮色、招名筆刷用色 */
export const SUPER_TONE: Record<SuperId, { main: number; deep: number; pale: number; brush: readonly [string, string]; ink: string; glow: string }> = {
  rex: { main: 0x38caff, deep: 0x1650ff, pale: 0xdcf8ff, brush: ['#0a2c86', '#1674e0'], ink: '#04143f', glow: '#38caff' },
  rin: { main: 0x24f5db, deep: 0x0a86b8, pale: 0xe2fffa, brush: ['#054a5e', '#0c9aa0'], ink: '#02262e', glow: '#24f5db' },
  diego: { main: 0xff8533, deep: 0xff3010, pale: 0xfff0b0, brush: ['#8c1c02', '#e8560c'], ink: '#4a0c00', glow: '#ffb03a' },
  luna: { main: 0xf38aff, deep: 0x8a3cff, pale: 0xffe6ff, brush: ['#3c1178', '#9a34c8'], ink: '#22064a', glow: '#f38aff' },
  victor: { main: 0xb6ff42, deep: 0x3f9a12, pale: 0xf4ffd0, brush: ['#1f4207', '#4f8c10'], ink: '#0f2402', glow: '#b6ff42' },
};
/** 打完最後一段後，主體特效完全淡出所需的步數上限 */
const TAIL = 30;
type Layer = 'back' | 'mid' | 'front';
interface Put { tex: string; frame?: number; x: number; y: number; w: number; h?: number; rot?: number; tint?: number; alpha?: number; flip?: boolean; oy?: number; add?: boolean; /** 流動幅度 0～1；省略為靜止貼圖 */ live?: number }
/** 畫面上的一次施放。模擬已移除（KO、回合結束）時自行走完收尾 */
interface Shown { c: Cast; t: number }

/** REX、RIN、DIEGO、LUNA、VICTOR 的超必殺演出。攻擊範圍以 core/casts.ts 為準，這裡的一切都不造成傷害。 */
export class SuperView {
  /** back 在雙方後方；mid 在對手前、出招者後；front 在最前 */
  readonly back: Phaser.GameObjects.Container; readonly mid: Phaser.GameObjects.Container; readonly front: Phaser.GameObjects.Container;
  dark = 0;
  private readonly pool: Phaser.GameObjects.Image[] = []; private used = 0;
  private readonly auras: Phaser.GameObjects.Image[];
  private readonly live: ReturnType<typeof livePipeline>;
  private shown: Shown[] = []; private t = 0; private cam = 0; private freeze = 0; private layer: Layer = 'mid';

  constructor(private readonly scene: Phaser.Scene, private readonly fx: ChiView, private readonly shake: ScreenShake, ids: readonly string[]) {
    for (const id of ids) if (id in SUPER_TONE) bakeBits(scene, id as SuperId);
    this.live = livePipeline(scene);
    const c = (...k: Phaser.GameObjects.GameObject[]): Phaser.GameObjects.Container => scene.add.container(0, 0, k);
    this.auras = [0, 1, 2, 3].map(() => scene.add.image(0, 0, VFX.glow).setVisible(false).setBlendMode(Phaser.BlendModes.ADD));
    this.back = c(...this.auras); this.mid = c(); this.front = c();
  }
  get count(): number { return this.shown.length; }
  clear(): void { this.shown = []; this.dark = 0; }
  /** 正在施放的玩家，用於決定上下層 */
  get caster(): 0 | 1 | null { const q = this.shown[this.shown.length - 1]; return q ? q.c.owner : null; }

  // ── 事件 ──
  react(e: SimEvent): void {
    if (e.type === 'roundStart') this.clear();
    else if (e.type === 'beat') this.beat(e.char, e.index, e.x, e.dir);
    else if (e.type === 'hit' && e.area) this.hit(e.area.char, e.x, e.y, e.area.dir, e.last || e.ko);
    else if (e.type === 'block' && e.area) {
      if (e.area.index === superSkill(e.area.char).power.length - 1) this.fx.novaBlock(e.x - e.area.dir * 14, e.y, e.area.dir);
      else { const T = SUPER_TONE[e.area.char]; this.wave(e.x, e.y, 16, 24, 86, 2, 0x8fe4ff); this.fx.sparkle(e.x, e.y, 14, 4.4, [0xffffff, 0xb8f2ff, T.main], 14); this.shake.hit(2, 6); }
    }
  }
  private wave(x: number, y: number, life: number, size: number, to: number, ratio: number, tint: number, alpha = 0.85, rot = 0): void { this.fx.parts.emit({ tex: VFX.wave, x, y, life, size, to, ratio, tint, alpha, rot }); }
  private flare(x: number, y: number, life: number, size: number, tint: number, alpha = 0.9): void { const q = this.fx.quiet; this.fx.parts.emit({ tex: VFX.glow, x, y, life, size: q ? size * 0.5 : size, to: size * 0.25, tint, alpha: q ? alpha * 0.4 : alpha }); }
  /** 從原圖裁出的碎片向外飛散。g 為重力，正值落下 */
  private bits(id: SuperId, x: number, y: number, n: number, v: number, size: number, life: number, g: number, o: { from?: number; to?: number; spin?: number; solid?: boolean; spread?: number } = {}): void {
    const { from = 0, to = TAU, spin = 0.1, solid = true, spread = 14 } = o;
    for (let i = 0; i < this.fx.n(n); i++) {
      const a = rnd(from, to), s = rnd(0.45, 1) * v, z = size * rnd(0.6, 1.3);
      this.fx.parts.emit({ tex: bitTex(id), frame: Math.floor(rnd(0, bitCount(id) - 0.01)), x: x + Math.cos(a) * spread, y: y + Math.sin(a) * spread, vx: Math.cos(a) * s, vy: Math.sin(a) * s, ay: g, drag: 0.965, life: life * rnd(0.7, 1.2), size: z, to: z * 0.55, rot: rnd(0, TAU), spin: rnd(-spin, spin), smoke: solid });
    }
  }
  /** 每一段打出的瞬間 */
  private beat(id: SuperId, i: number, ox: number, dir: 1 | -1): void {
    const F = this.fx, T = SUPER_TONE[id], at = (dx: number): number => ox + dx * dir;
    if (id === 'rex') {
      this.flare(at(78), GROUND_Y - 96, 9, 260, T.pale, 1); this.flare(at(78), GROUND_Y - 96, 20, 230, T.deep, 0.8);
      for (let k = 0; k < 3; k++) this.wave(at(70 + k * 16), GROUND_Y - 96, 14 + k * 5, 14 + k * 4, 70 + k * 26, 2.4, [T.pale, T.main, T.deep][k]);
      F.sparkle(at(80), GROUND_Y - 96, 34, 8.5, [T.pale, T.main, T.deep], 18); F.gust(at(0), 14, 4.6); this.shake.hit(5, 12);
    } else if (id === 'rin') {
      const y = GROUND_Y - 110;
      this.wave(at(106), y, 18, 60, 270 + i * 20, 0.62, i % 2 ? T.main : T.pale, 0.8, 0.5 - i * 0.4);
      this.bits('rin', at(106), y, 7, 5, 40, 26, 0.16, { spread: 84 }); this.drops(at(106), y, 14, 5.4); this.shake.hit(i === 3 ? 4 : 2, 8);
      if (i === 0) F.gust(at(60), 10, 4);
    } else if (id === 'diego') {
      const y = GROUND_Y - (i ? 130 : 70);
      this.flare(at(70), y, 10, i ? 300 : 190, T.pale); this.wave(at(60), i ? y : GROUND_Y + 2, 22, 40, i ? 300 : 260, i ? 1.1 : 0.14, T.main);
      this.bits('diego', at(80), y, i ? 20 : 10, i ? 6.5 : 4.5, 54, 30, -0.09, { from: -Math.PI * 0.95, to: -Math.PI * 0.05, solid: false, spin: 0.05 });
      F.sparkle(at(70), y, i ? 34 : 18, i ? 8 : 5, [T.pale, T.main, T.deep], 24); if (!i) F.gust(at(10), 12, 4.4); this.shake.hit(i ? 5.5 : 3, 10);
    } else if (id === 'luna') {
      const y = GROUND_Y + [-105, -144, -79][i];
      this.flare(at(70), y, 9, 170, T.pale); this.wave(at(70), y, 16, 30, 190, 1.4, [T.main, T.pale, T.deep][i], 0.8, dir * [0.7, -0.7, 0.1][i]);
      this.bits('luna', at(80), y, 7, 4.6, 30, 30, 0.07); this.stars(at(70), y, 8, 50); this.shake.hit(2.4 + i * 0.6, 8);
    } else {
      const x = at(65 + i * 120);
      this.flare(x, GROUND_Y - 10, 10, 200 + i * 26, T.pale); this.wave(x, GROUND_Y + 2, 26, 50, 250 + i * 40, 0.14, T.main);
      this.bits('victor', x, GROUND_Y - 14, 9 + i * 2, 7.4 + i * 0.7, 22 + i * 3, 40, 0.3, { from: -Math.PI * 0.86, to: -Math.PI * 0.14, spin: 0.22 });
      F.sparkle(x, GROUND_Y - 20, 16, 6.5, [T.pale, T.main, T.deep], 20); F.gust(x, 16, 4.4); this.smoke(x, 5, 0x5c5348);
      for (let k = 0; k < F.n(2); k++) F.bolt(x + rnd(-40, 40), GROUND_Y - rnd(30, 110), rnd(50, 90), rnd(0, TAU), T.main, 7);
      this.shake.hit(4.5 + i * 1.3, 11);
    }
  }
  private drops(x: number, y: number, n: number, v: number): void {
    for (let i = 0; i < this.fx.n(n); i++) { const a = rnd(0, TAU); this.fx.parts.emit({ tex: VFX.streak, x: x + Math.cos(a) * rnd(30, 110), y: y + Math.sin(a) * rnd(20, 80), vx: Math.cos(a) * rnd(1, v), vy: Math.sin(a) * rnd(1, v) - 1, ay: 0.2, drag: 0.98, life: rnd(18, 32), size: rnd(8, 18), to: 5, ratio: 0.22, along: true, tint: i % 3 ? 0x9ffcf0 : 0xffffff }); }
  }
  /** 閃爍的十字星 */
  private stars(x: number, y: number, n: number, r: number): void {
    for (let i = 0; i < this.fx.n(n); i++) { const px = x + rnd(-r, r), py = y + rnd(-r, r), z = rnd(12, 30), life = rnd(10, 22); for (const rot of [0, Math.PI / 2]) this.fx.parts.emit({ tex: VFX.glow, x: px, y: py, life, size: z, to: 2, ratio: 0.09, rot, tint: i % 2 ? 0xffffff : 0xffc8ff, fadeIn: 3 }); }
  }
  private smoke(x: number, n: number, tint: number): void {
    for (let i = 0; i < this.fx.n(n); i++) this.fx.parts.emit({ tex: VFX.puff, x: x + rnd(-40, 40), y: GROUND_Y - rnd(0, 16), vx: rnd(-1, 1), vy: -rnd(0.5, 1.7), drag: 0.97, life: rnd(30, 48), size: 34, to: rnd(70, 110), tint, alpha: 0.42, fadeIn: 5, smoke: true });
  }
  private hit(id: SuperId, x: number, y: number, dir: 1 | -1, last: boolean): void {
    const F = this.fx, T = SUPER_TONE[id], P = F.parts, tones = [T.pale, T.main, T.deep];
    if (!last) {
      this.flare(x, y, 8, 150, T.pale); this.wave(x, y, 14, 24, 140, 1, T.main); F.sparkle(x, y, 18, 6, tones, 16); this.bits(id, x, y, 6, 4.6, 36, 22, id === 'diego' ? -0.06 : 0.14, { solid: id !== 'diego' && id !== 'rex' }); this.shake.hit(3, 7);
      return;
    }
    this.flare(x, y, 10, 360, T.pale, 1); this.flare(x, y, 32, 340, T.deep, 0.7);
    this.wave(x, y, 22, 40, 330, 1, T.pale); this.wave(x, y, 30, 20, 260, 1, T.main); this.wave(x, GROUND_Y + 2, 30, 50, 400, 0.13, T.main, 0.8);
    // 放射狀的爆裂光芒
    for (let i = 0; i < F.n(16); i++) { const a = (i / 16) * TAU + rnd(-0.15, 0.15), v = rnd(3, 9); P.emit({ tex: VFX.streak, x: x + Math.cos(a) * 30, y: y + Math.sin(a) * 30, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 0.86, life: rnd(11, 18), size: rnd(90, 170), to: 30, ratio: 0.09, along: true, tint: tones[i % 3] }); }
    F.sparkle(x, y, 60, 10, tones, 26); F.gust(x, 18, 5.6); this.shake.hit(8.5, 18);
    if (id === 'rex') {
      // 音爆：直立壓縮環沿拳路穿出，橫向電弧
      for (let k = 0; k < 4; k++) P.emit({ tex: VFX.wave, x: x + dir * k * 10, y, vx: dir * (2 + k * 1.8), drag: 0.93, life: 18 + k * 4, size: 20, to: 90 + k * 34, ratio: 2.3, tint: tones[k % 3], alpha: 0.9 });
      for (let k = 0; k < F.n(14); k++) { const a = rnd(0, TAU); F.bolt(x + Math.cos(a) * 60, y + Math.sin(a) * 60, rnd(70, 140), a, k % 3 ? T.main : 0xffffff, rnd(7, 16), 4); }
      for (let k = 0; k < F.n(16); k++) P.emit({ tex: VFX.streak, x, y: y + rnd(-60, 60), vx: dir * rnd(6, 15), drag: 0.92, life: rnd(12, 22), size: rnd(60, 130), to: 20, ratio: 0.05, along: true, tint: tones[k % 3] });
      this.bits('rex', x, y, 12, 6, 74, 22, 0, { solid: false });
    } else if (id === 'rin') {
      this.drops(x, y, 60, 9); this.bits('rin', x, y, 20, 7.5, 62, 34, 0.2); for (let k = 0; k < 3; k++) this.wave(x, y, 20 + k * 6, 30, 180 + k * 70, 0.4, tones[k], 0.8, (k * Math.PI) / 3);
      this.smoke(x, 7, 0xb8f4f0);
    } else if (id === 'diego') {
      this.bits('diego', x, y, 30, 7.5, 74, 36, -0.14, { solid: false, spin: 0.06 }); this.smoke(x, 6, 0x4a1c10);
      // 火柱
      for (let k = 0; k < F.n(22); k++) P.emit({ tex: bitTex('diego'), frame: k % 2, x: x + rnd(-26, 26), y: GROUND_Y - rnd(0, 60), vy: -rnd(4, 10), drag: 0.95, life: rnd(16, 30), size: rnd(50, 90), to: 24, rot: -Math.PI / 2 + rnd(-0.4, 0.4), alpha: 0.9 });
    } else if (id === 'luna') {
      this.bits('luna', x, y, 28, 7.6, 40, 42, 0.17, { spin: 0.2 }); this.stars(x, y, 22, 90);
      for (const r of [0.7, -0.7]) this.wave(x, y, 22, 60, 380, 0.07, T.pale, 1, r);
    } else {
      this.bits('victor', x, y + 20, 26, 9, 34, 48, 0.32, { from: -Math.PI, to: 0, spin: 0.26 }); this.smoke(x, 12, 0x6a6052);
      for (let k = 0; k < F.n(8); k++) { const a = rnd(-Math.PI, 0); F.bolt(x + Math.cos(a) * 60, y + Math.sin(a) * 60, rnd(60, 120), a, k % 2 ? T.main : 0xffffff, rnd(8, 16), 3); }
      this.shake.hit(11, 22);
    }
  }

  // ── 每步 ──
  /** 蓄力進度 0～1，含開始時的定格 */
  private charge(q: Shown): number { const held = moveOf(q.c.id, q.c.move).freeze!.ticks; return sat((held - (q.t === 0 ? this.freeze : 0) + q.t) / (held + superSkill(q.c.id).start)); }
  /** 顯示招名的施放者：定格期間到動作開始後數步，之後讓出畫面 */
  get naming(): 0 | 1 | null { const q = this.shown.find((x) => x.t < 8); return q ? q.c.owner : null; }
  private endOf(id: SuperId): number { const m = superSkill(id); return m.start + m.beats[m.beats.length - 1] + TAIL; }
  /** 須在 ChiView.tick 之前呼叫：粒子由它統一推進 */
  tick(s: MatchState): void {
    this.t++; this.freeze = s.freeze;
    const keep: Shown[] = [];
    for (const q of this.shown) {
      if (s.casts.includes(q.c)) q.t = q.c.t;
      else if (q.t < superSkill(q.c.id).start) continue; // 起效前被打斷，直接收掉
      else q.t++;
      if (q.t < this.endOf(q.c.id)) keep.push(q);
    }
    for (const c of s.casts) if (!keep.some((q) => q.c === c) && c.t < this.endOf(c.id)) keep.push({ c, t: c.t });
    this.shown = keep;
    let want = 0;
    for (const q of keep) {
      const m = superSkill(q.c.id), a = q.t - m.start, last = m.beats[m.beats.length - 1];
      if (a < 0) { want = Math.max(want, 0.72); this.gather(q, this.charge(q)); }
      else { if (a <= last + 6) want = Math.max(want, 0.6); if (s.hitstop === 0) this.trail(q, a); }
    }
    this.dark += (want - this.dark) * (want > this.dark ? 0.4 : 0.055); if (this.dark < 0.01 && !want) this.dark = 0;
  }
  private gather(q: Shown, p: number): void {
    const { id, x, dir } = q.c, F = this.fx, P = F.parts, T = SUPER_TONE[id], at = (dx: number): number => x + dx * dir, tones = [T.pale, T.main, T.deep], k = this.t;
    this.shake.focus(x + 34 * dir - this.cam, 1 + 0.09 * p); this.shake.hit((id === 'victor' ? 1.4 : 0.5) + p, 3);
    if (k % 8 === 0) { F.gust(x, 5, 2 + 2 * p); this.wave(x, GROUND_Y + 2, 18, 30, 150 + 80 * p, 0.14, T.main, 0.6); }
    if (id === 'rex') {
      F.inhale(at(28), GROUND_Y - 92, 5, 60, 190, 18, tones);
      if (k % 2 === 0) F.bolt(at(rnd(-20, 60)), GROUND_Y - rnd(40, 130), 36 + 60 * p, rnd(0, TAU), k % 4 ? T.main : 0xffffff, 4);
    } else if (id === 'rin') {
      // 水流自腳邊盤旋而上
      for (let i = 0; i < F.n(5); i++) { const a = k * 0.32 + (i * TAU) / 5, h = (k * 3 + i * 27) % 130; P.emit({ tex: VFX.streak, x: x + Math.cos(a) * (62 - h * 0.2), y: GROUND_Y - h + Math.sin(a) * 9, vx: -Math.sin(a) * 4, vy: -1.6 + Math.cos(a), life: 13, size: rnd(16, 30), to: 6, ratio: 0.16, along: true, tint: i % 3 ? T.main : 0xffffff }); }
      if (k % 4 === 0) this.bits('rin', x, GROUND_Y - 14, 1, 2.6, 34, 18, -0.03, { spread: 40 });
    } else if (id === 'diego') {
      for (let i = 0; i < F.n(4); i++) P.emit({ tex: bitTex('diego'), frame: i % 2, x: x + rnd(-42, 42), y: GROUND_Y - rnd(0, 20), vx: rnd(-0.4, 0.4), vy: -rnd(1.6, 4.2), drag: 0.98, life: rnd(12, 24), size: rnd(26, 48) * (0.6 + p * 0.7), to: 10, rot: -Math.PI / 2 + rnd(-0.5, 0.5), alpha: 0.8 });
      F.inhale(at(20), GROUND_Y - 60, 3, 60, 170, 18, tones);
    } else if (id === 'luna') {
      F.inhale(at(10), GROUND_Y - 100, 3, 70, 200, 22, tones); if (k % 3 === 0) this.stars(x, GROUND_Y - 90, 2, 90);
    } else {
      // 地面碎石被震起
      if (k % 2 === 0) for (let i = 0; i < F.n(2); i++) P.emit({ tex: bitTex('victor'), frame: i % 2 + 1, x: x + rnd(-110, 110), y: GROUND_Y + rnd(-2, 6), vy: -rnd(0.8, 2.4) * (0.6 + p), drag: 0.99, life: rnd(20, 34), size: rnd(7, 17), rot: rnd(0, TAU), spin: rnd(-0.12, 0.12), smoke: true });
      F.inhale(x, GROUND_Y - 40, 3, 60, 170, 18, tones);
    }
  }
  private trail(q: Shown, a: number): void {
    const { id, x, dir } = q.c, F = this.fx, P = F.parts, T = SUPER_TONE[id], at = (dx: number): number => x + dx * dir, tones = [T.pale, T.main, T.deep];
    if (id === 'rex') {
      if (a > 17 || q.c.contact) return;
      const f = 86 + 22 * a;
      for (let i = 0; i < F.n(8); i++) P.emit({ tex: VFX.streak, x: at(f - rnd(0, 170)), y: GROUND_Y - 96 + rnd(-74, 74), vx: dir * rnd(2, 10), life: rnd(8, 16), size: rnd(40, 100), to: 14, ratio: 0.05, along: true, tint: tones[i % 3] });
      if (a % 3 === 0) P.emit({ tex: VFX.wave, x: at(f - 30), y: GROUND_Y - 96, vx: -dir * 0.8, life: 16, size: 36, to: 64, ratio: 2.6, tint: a % 2 ? T.main : T.pale, alpha: 0.8 });
      F.bolt(at(f - rnd(20, 140)), GROUND_Y - 96 + rnd(-60, 60), rnd(50, 100), rnd(-0.6, 0.6), a % 2 ? T.main : 0xffffff, 5); F.gust(at(f - 30), 3, 3); this.shake.hit(1.6, 3);
    } else if (id === 'rin') {
      if (a > 24) return;
      for (let i = 0; i < F.n(6); i++) { const r = a * 0.34 + (i * TAU) / 6, R = rnd(86, 124); P.emit({ tex: VFX.streak, x: at(106 + Math.cos(r) * R), y: GROUND_Y - 112 + Math.sin(r) * R * 0.8, vx: -dir * Math.sin(r) * 6, vy: Math.cos(r) * 5, ay: 0.08, life: rnd(9, 17), size: rnd(18, 38), to: 6, ratio: 0.14, along: true, tint: i % 3 ? T.main : 0xffffff }); }
    } else if (id === 'diego') {
      if (a > 18) return; const p = sat(a / 12);
      for (let i = 0; i < F.n(4); i++) P.emit({ tex: bitTex('diego'), frame: i % 2, x: at(60 + 40 * p + rnd(-50, 40)), y: GROUND_Y - 30 - 90 * p + rnd(-40, 40), vx: dir * rnd(-0.6, 1.2), vy: -rnd(1, 4), life: rnd(12, 24), size: rnd(34, 64), to: 14, rot: -Math.PI / 2 + rnd(-0.6, 0.6), alpha: 0.85 });
      for (let i = 0; i < F.n(5); i++) P.emit({ tex: VFX.streak, x: at(rnd(0, 170)), y: GROUND_Y - rnd(0, 190), vx: rnd(-0.6, 0.6), vy: -rnd(2, 6), life: rnd(12, 24), size: rnd(8, 20), to: 4, ratio: 0.14, along: true, tint: tones[i % 3] });
    } else if (id === 'luna') {
      superSkill(id).beats.forEach((b, i) => {
        const u = a - b; if (u < 0 || u > 11) return; const f = 94 + 30 * Math.min(10, u), y = GROUND_Y + [-105, -144, -79][i];
        this.stars(at(f - rnd(60, 160)), y, 1, 60);
        for (let j = 0; j < F.n(2); j++) P.emit({ tex: VFX.streak, x: at(f - rnd(20, 140)), y: y + rnd(-70, 70), vx: dir * rnd(1, 5), life: rnd(10, 20), size: rnd(14, 40), to: 6, ratio: 0.07, along: true, tint: tones[j] });
        if (u % 3 === 0) this.bits('luna', at(f - 60), y, 1, 2, 24, 26, 0.09, { spread: 40 });
      });
    }
  }

  // ── 畫面 ──
  draw(cam: number, sprites: readonly Phaser.GameObjects.Image[]): void {
    this.cam = cam; this.used = 0; if (this.live) this.live.time = this.t / 60;
    this.auras.forEach((a) => a.setVisible(false));
    for (const q of this.shown) {
      const id = q.c.id, a = q.t - superSkill(id).start;
      if (a < 0) { const p = this.charge(q); this.aura(q.c.owner, sprites[q.c.owner], SUPER_TONE[id], p); this.focus(q, p); }
      else this[id](q, a);
    }
    for (let i = this.used; i < this.pool.length; i++) this.pool[i].setVisible(false);
  }
  private put(o: Put): void {
    if ((o.alpha ?? 1) <= 0.004 || o.w <= 0 || !this.scene.textures.exists(o.tex)) return;
    let im = this.pool[this.used++];
    if (!im) { im = this.scene.add.image(0, 0, o.tex); this.pool.push(im); }
    const f = im.setTexture(o.tex, o.frame).frame; this[this.layer].add(im);
    // 流動著色器以灰階 tint 傳遞幅度，因此不能同時上色
    if (o.live !== undefined && this.live) { const g = Math.round(sat(o.live) * 255); im.setPipeline(this.live); im.setTint((g << 16) | (g << 8) | g); } else { im.resetPipeline(); im.setTint(o.tint ?? 0xffffff); }
    im.setVisible(true).setBlendMode(o.add ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL).setFlipX(o.flip ?? false).setOrigin(0.5, o.oy ?? 0.5).setPosition(o.x - this.cam, o.y)
      .setScale(o.w / f.width, (o.h ?? (o.w * f.height) / f.width) / f.height).setRotation(o.rot ?? 0).setAlpha(sat(o.alpha ?? 1));
  }
  /** 以出招原點、面向右為準放置角色特效原圖 */
  private art(q: Shown, dx: number, dy: number, w: number, h: number, rot: number, alpha: number, o: Partial<Put> = {}): void {
    const { id, x, dir } = q.c; this.put({ tex: superTex(id), x: x + dx * dir, y: GROUND_Y + dy, w, h, rot: rot * dir, alpha, flip: dir === -1, ...o });
  }
  private ring(q: Shown, dx: number, dy: number, w: number, h: number, rot: number, alpha: number, tint: number, i = 0): void { this.put({ tex: VFX.ring, frame: (Math.floor(this.t / 1.5) + i * 4) % RINGS, x: q.c.x + dx * q.c.dir, y: GROUND_Y + dy, w, h, rot: rot * q.c.dir, alpha, tint, add: true }); }
  private glow(q: Shown, dx: number, dy: number, w: number, h: number, tint: number, alpha: number): void { this.put({ tex: VFX.glow, x: q.c.x + dx * q.c.dir, y: GROUND_Y + dy, w, h, tint, alpha: this.fx.quiet ? alpha * 0.6 : alpha, add: true }); }
  private aura(who: number, sp: Phaser.GameObjects.Image, T: { main: number; deep: number }, p: number): void {
    [T.deep, T.main].forEach((tint, k) => {
      const a = this.auras[who * 2 + k], g = (k ? 1.03 : 1.075) + 0.018 * Math.sin(this.t * (k ? 0.9 : 0.55)) + 0.03 * p;
      a.setTexture(sp.texture.key, sp.frame.name).setFlipX(sp.flipX).setOrigin(sp.originX, sp.originY).setScale(sp.scaleX * g, sp.scaleY * g).setPosition(sp.x - (0.5 - sp.originX) * sp.displayWidth * (g - 1) + rnd(-0.6, 0.6), sp.y - (0.5 - sp.originY) * sp.displayHeight * (g - 1)).setTintFill(tint).setAlpha(Math.min(1, 0.4 + 0.6 * p) * (this.fx.quiet ? 0.5 : 0.85)).setVisible(true);
    });
  }
  /** 蓄力：各自的意象在身後或身前成形 */
  private focus(q: Shown, p: number): void {
    const id = q.c.id, T = SUPER_TONE[id], t = this.t, w = Math.sin(t * 0.5);
    this.layer = 'back'; this.glow(q, 0, 3, 110 + 170 * p, 16 + 10 * p, T.main, 0.35 + 0.4 * p); this.glow(q, 6, -76, 210 + 90 * p, 250, T.deep, 0.35 + 0.3 * p);
    if (id === 'rex') {
      for (let i = 0; i < 3; i++) this.ring(q, 18, -84, (150 - 34 * i) * (1.25 - 0.5 * p), 190 - 30 * i, 0.15 + i * 0.5 + t * 0.05, 0.3 + 0.6 * p, [T.main, T.pale, T.deep][i], i);
      this.layer = 'front'; const z = 24 + 46 * p * p;
      this.glow(q, 52, -84, z * 2.4, z * 2.4, T.main, 0.6 * p + 0.2); this.art(q, 48, -84, z * 1.1, z * 0.92, 0, 0.35 + 0.6 * p, { live: 0.8, add: true }); this.glow(q, 58, -84, z * 0.8, z * 0.8, 0xffffff, 0.6 * p);
    } else if (id === 'rin') {
      const z = 130 + 70 * p; this.art(q, 4, -72, z, z, -1.9 + t * 0.13, 0.25 + 0.6 * p, { live: 0.7 });
      for (let i = 0; i < 3; i++) this.ring(q, 0, -14 - 42 * i, 130 - 16 * i + 6 * w, 34, 0.1 * (i - 1), 0.35 + 0.5 * p, i % 2 ? T.pale : T.main, i);
    } else if (id === 'diego') {
      const z = 120 + 90 * p; this.art(q, -6, -92 - 16 * p, z, z, -0.15 + 0.04 * w, 0.15 + 0.6 * p, { live: 1, add: true });
      this.glow(q, 22, -62, 70 + 50 * p, 70 + 50 * p, T.main, 0.3 + 0.5 * p);
    } else if (id === 'luna') {
      const z = 150 + 46 * p; this.glow(q, -4, -112, z * 1.5, z * 1.5, T.main, 0.3 + 0.25 * p);
      this.art(q, -8, -108, z, z, 0.5 - 1.1 * p, 0.25 + 0.65 * p, { live: 0.35 }); this.art(q, -8, -108, z * 1.1, z * 1.1, 0.7 - 1.3 * p, 0.3 * p, { live: 0.35, add: true });
      this.ring(q, -4, -108, z * 1.25, z * 0.36, 0.35, 0.5 * p + 0.2, T.pale); this.ring(q, -4, -108, z * 1.25, z * 0.36, -0.5, 0.5 * p + 0.2, T.main, 1);
    } else {
      // 裂縫沿地面蔓延，亮度隨震動起伏
      for (let i = 0; i < 4; i++) this.put({ tex: VFX.bolt, frame: (i + Math.floor(t / 9)) % BOLTS, x: q.c.x + (-90 + i * 60) * (0.5 + 0.6 * p), y: GROUND_Y + 4 + (i % 2) * 5, w: 90 + 50 * p, h: 20, tint: T.main, alpha: (0.4 + 0.6 * p) * (0.75 + 0.25 * w), add: true });
      this.art(q, -30, 8, 110 + 60 * p, 40 + 60 * p, 0, 0.75 * p, { oy: 0.94 }); this.art(q, 44, 8, 90 + 50 * p, 30 + 46 * p, 0, 0.75 * p, { oy: 0.94 });
      for (let i = 0; i < 2; i++) this.ring(q, 0, 2, 180 + 90 * p + i * 40, 26, 0, 0.4 + 0.5 * p, T.main, i);
    }
  }
  /** 蒼雷・破音拳：電光巨拳向前貫穿，碰到對手後停在接觸點消散 */
  private rex(q: Shown, a: number): void {
    const T = SUPER_TONE.rex, hit = q.c.contact ? q.c.contact.tick - 11 : 100, u = Math.min(17, a, hit), f = 86 + 22 * u, w = 160 + 135 * sat(a / 8), k = Math.min(1 - (a - u) / 11, (26 - a) / 7);
    if (k <= 0) return;
    this.layer = 'mid'; this.glow(q, f - 60, -96, w * 1.5, w * 1.1, T.deep, 0.75 * k); this.glow(q, f - 40, 3, w * 1.4, 26, T.main, 0.6 * k);
    if (a === u) for (let i = 3; i > 0; i--) this.art(q, f - w / 2 - i * 17, -96, w * (1 - i * 0.05), w * 0.83 * (1 - i * 0.07), 0, k * 0.22, { live: 1, add: true });
    const z = 1 + 0.03 * Math.sin(this.t * 1.3); this.art(q, f - w / 2, -96, w * z, w * 0.83 * (2 - z), 0, k, { live: 0.8 }); this.art(q, f - w / 2, -96, w * 1.05, w * 0.88, 0, k * (0.22 + 0.12 * Math.sin(this.t)), { live: 0.8, add: true });
    for (let j = 0; j < 3; j++) this.ring(q, f - 78 - 47 * j, -95, 34, 158 + j * 20 + 6 * Math.sin(this.t * 0.6 + j), 0.12, k * 0.9, [T.pale, T.main, T.deep][j], j);
  }
  /** 滄龍・迴天舞：水龍繞身盤旋，每段加速一次 */
  private rin(q: Shown, a: number): void {
    const T = SUPER_TONE.rin, k = sat((31 - a) / 10), g = 0.55 + 0.45 * sat(a / 5), r = (232 + Math.sin(a * 0.52) * 18) * g, rot = -0.84 + a * 0.115 + 0.12 * Math.sin(a * 1.05);
    if (k <= 0) return;
    this.layer = 'mid'; this.glow(q, 106, -112, 330 * g, 270 * g, T.deep, 0.6 * k); this.glow(q, 100, 3, 280 * g, 24, T.main, 0.55 * k);
    this.art(q, 106, -112, r * 0.84, r * 0.84, rot + 2.6, k * 0.4, { live: 1, add: true }); this.art(q, 106, -112, r * 1.06, r * 1.06, rot - 0.24, k * 0.22, { live: 1, add: true });
    this.art(q, 106, -112, r, r, rot, k, { live: 0.75 });
    this.layer = 'front'; for (let j = 0; j < 3; j++) this.ring(q, 108, -110, 262 * g, 150 * g, (j * Math.PI) / 3 + a * 0.12, k * 0.6, [T.pale, T.main, 0xb58cff][j], j);
  }
  /** 焚天・鳳凰膝：火鳳自膝前展翼，隨第二段衝上高空 */
  private diego(q: Shown, a: number): void {
    const T = SUPER_TONE.diego, k = sat((26 - a) / 10), p = sat(a / 12), over = Math.max(0, a - 12), z = (170 + 112 * p) * (1 + 0.035 * Math.sin(a * 0.9)), x = 97 + 39 * p + over * 1.6, y = -78 - 78 * p - over * 4.5, rot = 0.25 - 0.39 * p;
    if (k <= 0) return;
    this.layer = 'mid'; this.glow(q, x - 10, y, z * 1.5, z * 1.4, T.deep, 0.7 * k); this.glow(q, 70, 3, 230, 26, T.main, 0.7 * k * (1 - p * 0.5));
    for (let i = 3; i > 0; i--) this.art(q, x - 9 * i, y + 17 * i, z * (1 - 0.06 * i), z * (1 - 0.06 * i), rot + 0.07 * i, k * 0.2, { live: 1, add: true });
    // 上下拍翼
    this.art(q, x, y, z, z * (1 + 0.05 * Math.sin(a * 0.8)), rot, k, { live: 1 }); this.art(q, x, y, z * 1.04, z * 1.04, rot, k * 0.28, { live: 1, add: true });
    this.glow(q, x + z * 0.18, y - z * 0.06, z * 0.5, z * 0.5, T.pale, 0.4 * k); this.layer = 'front'; this.ring(q, 70, -40 - 100 * p, 190, 50, -0.3, 0.7 * k, T.main);
  }
  /** 星蝕・三日月：中、高、低三道紫晶弧光依序飛出 */
  private luna(q: Shown, a: number): void {
    const T = SUPER_TONE.luna; this.layer = 'mid';
    superSkill('luna').beats.forEach((b, i) => {
      const u = a - b; if (u < 0 || u > 18) return;
      const f = 94 + 30 * Math.min(10, u), y = [-105, -144, -79][i], k = sat((18 - u) / 7), g = 0.6 + 0.4 * sat(u / 3), rot = [0.84, -0.72, 0.2][i] + 0.05 * u;
      this.glow(q, f - 80, y, 260 * g, 240 * g, i === 1 ? T.main : T.deep, 0.55 * k);
      if (u <= 10) for (let j = 3; j > 0; j--) this.art(q, f - 90 - j * 24, y, 190 * g * (1 - 0.05 * j), 196 * g * (1 - 0.05 * j), rot - 0.12 * j, k * 0.2, { live: 0.4, add: true });
      this.art(q, f - 90, y, 190 * g, 196 * g, rot, k, { live: 0.3 }); this.art(q, f - 90, y, 200 * g, 206 * g, rot, k * (0.25 + 0.15 * Math.sin(this.t * 0.9 + i)), { live: 0.3, add: true });
      this.ring(q, f - 70, y, 210 * g, 54, rot + 1.2, 0.6 * k, T.pale, i);
    });
  }
  /** 斷層・翡翠崩城：四列岩柱由近而遠破土，越遠越高；畫在雙方後方 */
  private victor(q: Shown, a: number): void {
    const T = SUPER_TONE.victor; this.layer = 'back';
    superSkill('victor').beats.forEach((b, i) => {
      const u = a - b; if (u < 0 || u > 24) return;
      const rise = Math.min(1, 0.4 + u * 0.22), pop = u < 8 ? 0.1 * Math.sin((u / 8) * Math.PI) : 0, h = (126 + i * 38) * (rise + pop), k = sat((24 - u) / 11), dx = 65 + i * 120, sink = u > 15 ? (u - 15) * 2.4 : 0;
      this.glow(q, dx, -h * 0.4, 250, h * 1.7, T.deep, 0.75 * k); this.art(q, dx, 8 + sink, 186 + i * 12, h, 0, k, { oy: 0.945 });
      this.art(q, dx, 8 + sink, 190 + i * 12, h * 1.02, 0, k * (u < 6 ? 0.7 - u * 0.08 : 0.18 + 0.1 * Math.sin(this.t * 0.8 + i)), { oy: 0.945, add: true });
      this.glow(q, dx, 3, 190 + u * 6, 26, T.main, 0.85 * k); this.ring(q, dx, 2, 110 + u * 9, 20 + u * 1.4, 0, 0.9 * sat((18 - u) / 14), T.pale, i);
    });
    // 地面裂縫把各列連起來
    const reach = Math.min(3, Math.floor(a / 6)); for (let i = 0; i <= reach; i++) this.put({ tex: VFX.bolt, frame: (i + Math.floor(this.t / 5)) % BOLTS, x: q.c.x + (40 + i * 120) * q.c.dir, y: GROUND_Y + 6, w: 160, h: 26, tint: T.main, alpha: 0.9 * sat((40 - a) / 14), add: true });
  }
}
