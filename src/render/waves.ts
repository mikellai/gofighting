import Phaser from 'phaser';
import { shotSkill } from '../core/projectiles';
import { skills } from '../core/waves.mjs';
import type { FighterState, MatchState, Projectile, ShotTag, SimEvent } from '../core/types';
import { GROUND_Y } from '../data/constants';
import { moveOf } from '../data/moves';
import type { ChiView } from './chi';
import type { ScreenShake } from './shake';
import { bakeWave, bitCount, bitTex, livePipeline, RINGS, VFX, waveBody } from './vfxtex';

type Kind = 'thunder' | 'tide';
const isWave = (k: string): k is Kind => k === 'thunder' || k === 'tide';
const CHAR = { thunder: 'rex', tide: 'rin' } as const;
const TAU = Math.PI * 2, rnd = Phaser.Math.FloatBetween;
const TONE = {
  thunder: { pale: 0xe4f8ff, main: 0x38caff, deep: 0x1650ff, spark: [0xffffff, 0x8fe4ff, 0x26a8ff] },
  tide: { pale: 0xe2fffa, main: 0x2cf0d4, deep: 0x0a86b8, spark: [0xffffff, 0x7dfff0, 0xd498ff] },
} as const;
const GOLD = 0xffc67d, VIOLET = 0xb86cff;
/** 蓄力時拳面／掌心的位置：[出招後第幾步, x, y]，相對腳底、面向右；中間值以線性補間 */
const HAND: Record<Kind, readonly (readonly [number, number, number])[]> = {
  thunder: [[0, 36, -76], [5, 48, -73], [8, 60, -73], [9, 68, -73]],
  tide: [[0, 39, -97], [2, 44, -97], [3, 55, -97]],
};
interface Put { tex: string; frame?: number; x: number; y: number; w: number; h?: number; rot?: number; tint?: number; alpha?: number; flip?: boolean; ox?: number; add?: boolean; /** 原圖筆觸的流動幅度 0～1 */ live?: number }

/** REX 蒼雷穿波與 RIN 碧潮輪。主體是素材包原圖，位置取自模擬狀態；尾跡、音爆環、水滴與爆炸都只是演出，不參與判定。 */
export class WaveView {
  readonly layer: Phaser.GameObjects.Container;
  private readonly pool: Phaser.GameObjects.Image[] = []; private used = 0;
  private readonly live: ReturnType<typeof livePipeline>;
  private t = 0; private cam = 0;

  constructor(private readonly scene: Phaser.Scene, private readonly fx: ChiView, private readonly shake: ScreenShake) {
    bakeWave(scene, 'rex'); bakeWave(scene, 'rin');
    this.live = livePipeline(scene); this.layer = scene.add.container(0, 0);
  }

  // ── 事件 ──
  react(e: SimEvent): void {
    if (e.type === 'launch' && isWave(e.kind)) { if (e.kind === 'thunder') this.thunderOut(e.x, e.y, e.dir); else this.tideOut(e.x, e.y, e.dir); }
    else if ((e.type === 'hit' || e.type === 'block') && e.shot && isWave(e.shot.kind)) this.impact(e.type, e.x, e.y, e.shot, e.shot.kind);
  }
  private ring(x: number, y: number, life: number, size: number, to: number, ratio: number, tint: number, alpha = 0.85, rot = 0): void { this.fx.parts.emit({ tex: VFX.wave, x, y, life, size, to, ratio, tint, alpha, rot }); }
  private flare(x: number, y: number, life: number, size: number, tint: number, alpha = 0.9): void { const q = this.fx.quiet; this.fx.parts.emit({ tex: VFX.glow, x, y, life, size: q ? size * 0.5 : size, to: size * 0.25, tint, alpha: q ? alpha * 0.4 : alpha }); }
  /** 由超必殺原圖裁出的電光／水花碎片 */
  private bits(k: Kind, x: number, y: number, n: number, v: number, size: number, life: number, o: { from?: number; to?: number; g?: number } = {}): void {
    const id = CHAR[k], { from = 0, to = TAU, g = 0 } = o;
    for (let i = 0; i < this.fx.n(n); i++) {
      const a = rnd(from, to), s = rnd(0.4, 1) * v, z = size * rnd(0.6, 1.25);
      this.fx.parts.emit({ tex: bitTex(id), frame: Math.floor(rnd(0, bitCount(id) - 0.01)), x: x + Math.cos(a) * 8, y: y + Math.sin(a) * 8, vx: Math.cos(a) * s, vy: Math.sin(a) * s, ay: g, drag: 0.95, life: life * rnd(0.7, 1.2), size: z, to: z * 0.5, rot: rnd(0, TAU), spin: rnd(-0.12, 0.12), smoke: k === 'tide' });
    }
  }
  /** 受重力落下的水滴 */
  private drop(x: number, y: number, vx: number, vy: number, tint: number, life = rnd(16, 28)): void {
    const z = rnd(5, 10); this.fx.parts.emit({ tex: VFX.glow, x, y, vx, vy, ay: 0.2, drag: 0.985, life, size: z * 1.5, to: z * 0.7, ratio: 0.7, along: true, tint }); this.fx.parts.emit({ tex: VFX.glow, x, y, vx, vy, ay: 0.2, drag: 0.985, life, size: z * 0.7, to: z * 0.4, ratio: 0.7, along: true });
  }
  private thunderOut(x: number, y: number, dir: 1 | -1): void {
    const T = TONE.thunder, hx = x - dir * 6;
    this.flare(hx, y, 8, 130, T.pale, 1); this.flare(hx, y, 15, 120, T.deep, 0.8);
    // 出拳瞬間的音爆環：垂直於飛行方向
    for (let i = 0; i < 3; i++) this.ring(hx + dir * i * 13, y, 12 + i * 4, 9, 34 - i * 6, 2.5, [T.pale, T.main, T.deep][i], 0.95);
    for (let i = 0; i < this.fx.n(4); i++) this.fx.bolt(hx + dir * rnd(-8, 30), y + rnd(-16, 16), rnd(30, 56), rnd(-0.7, 0.7) + (dir < 0 ? Math.PI : 0), T.main, rnd(5, 9), 1);
    this.fx.sparkle(hx, y, 18, 5.6, [...T.spark], 14); this.fx.gust(x - dir * 60, 5, 2.6); this.shake.hit(1.8, 6);
  }
  private tideOut(x: number, y: number, dir: 1 | -1): void {
    const T = TONE.tide, hx = x - dir * 5;
    this.flare(hx, y, 10, 110, T.pale, 0.9); this.ring(hx, y, 11, 12, 60, 1, T.main, 0.8); this.ring(hx, y, 12, 8, 40, 1.5, VIOLET, 0.8, 0.3 * dir);
    for (let i = 0; i < this.fx.n(14); i++) { const a = rnd(0, TAU), v = rnd(1, 3.4); this.drop(hx + Math.cos(a) * 12, y + Math.sin(a) * 12, Math.cos(a) * v, Math.sin(a) * v - 0.8, T.spark[i % 3]); }
    this.shake.hit(1, 5);
  }
  private impact(type: 'hit' | 'block', x: number, y: number, { dir }: ShotTag, k: Kind): void {
    const T = TONE[k], F = this.fx;
    if (type === 'block') {
      // 金色護盾：面向來波的扁橢圓光環
      this.flare(x, y, 12, 110, GOLD); this.flare(x, y, 18, 90, T.main, 0.5);
      for (let i = 0; i < 3; i++) this.ring(x - dir * i * 4, y, 18 + i * 3, 22 + i * 4, 44 + i * 13, 2, [0xffdc8c, 0xffae38, 0xff8a1c][i], 1); this.fx.parts.emit({ tex: VFX.glow, x: x - dir * 4, y, life: 18, size: 46, to: 70, ratio: 2, tint: 0xff9a2c, alpha: F.quiet ? 0.3 : 0.7 });
      F.sparkle(x, y, 14, 4.4, [0xffffff, GOLD, T.main], 15);
      if (k === 'thunder') for (let i = 0; i < F.n(2); i++) F.bolt(x + rnd(-10, 10), y + rnd(-26, 26), rnd(28, 44), rnd(0, TAU), T.main, 7, 1);
      else for (let i = 0; i < F.n(10); i++) this.drop(x, y + rnd(-16, 16), -dir * rnd(0.6, 3), -rnd(0.4, 3), T.spark[i % 3]);
      this.shake.hit(2, 6); return;
    }
    this.flare(x, y, 8, 190, T.pale, 1); this.flare(x, y, 20, 170, T.deep, 0.75);
    if (k === 'thunder') {
      this.ring(x, y, 11, 24, 112, 1, T.pale, 0.7); this.ring(x, y, 14, 12, 50, 2.3, T.main, 0.95); this.ring(x, GROUND_Y + 2, 16, 30, 140, 0.14, T.main, 0.5);
      // 爆炸主體：雷電原圖朝多個方向炸開
      for (let i = 0; i < 11; i++) { const a = (i / 11) * TAU + rnd(-0.22, 0.22), z = rnd(44, 100); F.parts.emit({ tex: waveBody('rex'), x: x + Math.cos(a) * z * 0.22, y: y + Math.sin(a) * z * 0.22, vx: Math.cos(a) * z * 0.045, vy: Math.sin(a) * z * 0.045, drag: 0.8, life: rnd(8, 13), size: z * 0.7, to: z, ratio: rnd(0.3, 0.55), rot: a, smoke: i % 3 === 0, alpha: F.quiet ? 0.4 : 0.9 }); }
      F.parts.emit({ tex: VFX.glow, x, y, life: 12, size: 74, to: 30, tint: T.pale, alpha: F.quiet ? 0.3 : 0.9 });
      for (let i = 0; i < F.n(14); i++) { const a = (i / 14) * TAU + rnd(-0.16, 0.16), v = rnd(2.5, 7); F.parts.emit({ tex: VFX.streak, x: x + Math.cos(a) * 12, y: y + Math.sin(a) * 12, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 0.86, life: rnd(11, 18), size: rnd(40, 84), to: 16, ratio: 0.1, along: true, tint: T.spark[i % 3] }); }
      for (let i = 0; i < F.n(7); i++) { const a = rnd(0, TAU); F.bolt(x + Math.cos(a) * 24, y + Math.sin(a) * 24, rnd(38, 74), a, i % 3 ? T.main : 0xffffff, rnd(6, 14), 2); }
      this.bits(k, x, y, 6, 3.6, 44, 18); F.sparkle(x, y, 26, 6.5, [...T.spark], 18);
    } else {
      this.ring(x, y, 12, 26, 104, 1, T.main, 0.8); this.ring(x, y, 14, 14, 74, 1.5, VIOLET, 0.85, 0.4 * dir); this.ring(x, GROUND_Y + 2, 18, 30, 150, 0.14, T.pale, 0.6);
      // 水輪原圖碎開並擴大
      for (let i = 0; i < 2; i++) F.parts.emit({ tex: waveBody('rin'), x, y, life: 11 + i * 4, size: 66, to: 96 + i * 22, rot: rnd(0, TAU), spin: 0.2 * dir, smoke: true, alpha: 0.85 - i * 0.35 });
      // 水冠：大片水花向上翻起，水滴隨重力落下
      this.bits(k, x, y, 12, 5.2, 42, 26, { from: -Math.PI * 0.95, to: -Math.PI * 0.05, g: 0.2 }); this.bits(k, x, y, 5, 3, 34, 20, { g: 0.14 });
      for (let i = 0; i < F.n(30); i++) { const a = rnd(-Math.PI, 0.3), v = rnd(1.4, 6.4); this.drop(x + Math.cos(a) * 10, y + Math.sin(a) * 10, Math.cos(a) * v + dir * 0.6, Math.sin(a) * v - 0.6, T.spark[i % 3], rnd(20, 36)); }
      for (let i = 0; i < F.n(5); i++) F.parts.emit({ tex: VFX.puff, x: x + rnd(-22, 22), y: y + rnd(-18, 18), vx: rnd(-0.8, 0.8), vy: -rnd(0.1, 0.8), life: rnd(20, 30), size: 26, to: 64, tint: 0xa8f4ec, alpha: 0.34, smoke: true });
    }
    this.shake.hit(3.6, 9);
  }

  // ── 每步 ──
  private charging(f: FighterState): { kind: Kind; p: number; x: number; y: number } | null {
    const m = f.state === 'attack' && f.move ? moveOf(f.char, f.move) : null;
    if (!m?.projectile || !isWave(m.projectile) || f.emitted || f.moveT > m.startup) return null;
    const e = f.moveT - 1, L = HAND[m.projectile]; let i = 0;
    while (i < L.length - 2 && L[i + 1][0] <= e) i++;
    const a = L[i], b = L[i + 1], k = Math.min(1, (e - a[0]) / (b[0] - a[0]));
    return { kind: m.projectile, p: f.moveT / m.startup, x: f.x + (a[1] + (b[1] - a[1]) * k) * f.facing, y: GROUND_Y + f.y + a[2] + (b[2] - a[2]) * k };
  }
  tick(s: MatchState): void {
    if (s.hitstop > 0 || s.freeze > 0) return;
    this.t++;
    for (const f of s.f) {
      const c = this.charging(f); if (!c) continue;
      const T = TONE[c.kind]; this.fx.inhale(c.x, c.y, 3, 16, 46, 8, T.spark);
      if (c.kind === 'thunder' && this.t % 2 === 0) this.fx.bolt(c.x + rnd(-6, 6), c.y + rnd(-6, 6), rnd(18, 30), rnd(0, TAU), T.main, 4);
    }
    for (const q of s.shots) { if (q.kind === 'thunder') this.thunderTrail(q); else if (q.kind === 'tide') this.tideTrail(q); }
  }
  private thunderTrail(q: Projectile): void {
    const F = this.fx, T = TONE.thunder, y = GROUND_Y + q.y, d = q.dir, len = Math.min(104, q.travel);
    // 音爆環：每隔幾步留在原地擴張，波身從中穿出
    if (q.age % 5 === 2) { this.ring(q.x - d * 14, y, 11, 14, 38, 2.4, T.pale, 0.9); this.ring(q.x - d * 20, y, 14, 10, 28, 2.4, T.main, 0.85); }
    for (let i = 0; i < F.n(4); i++) F.parts.emit({ tex: VFX.streak, x: q.x - d * rnd(4, 30 + len), y: y + rnd(-20, 20), vx: d * rnd(0.4, 3), life: rnd(7, 14), size: rnd(22, 58), to: 10, ratio: 0.055, along: true, tint: T.spark[i % 3], alpha: 0.85 });
    if (this.t % 2 === 0) F.bolt(q.x - d * rnd(20, 40 + len), y + rnd(-22, 22), rnd(24, 48), rnd(-0.5, 0.5) + (d < 0 ? Math.PI : 0), this.t % 4 ? T.main : 0xffffff, 4, 2);
    if (this.t % 3 === 0) F.gust(q.x - d * 30, 2, 1.4);
  }
  private tideTrail(q: Projectile): void {
    const F = this.fx, T = TONE.tide, y = GROUND_Y + q.y, d = q.dir, r = this.radius(q);
    // 沿輪緣切線甩出的水滴
    for (let i = 0; i < F.n(2); i++) { const a = rnd(0, TAU), v = rnd(1, 2.6); this.drop(q.x + Math.cos(a) * r, y + Math.sin(a) * r, -Math.sin(a) * v * d + d * 1.4, Math.cos(a) * v * d - 0.5, T.spark[i % 2]); }
    // 掠過地面時帶起水霧
    if (q.age % 3 === 0) { F.parts.emit({ tex: VFX.puff, x: q.x - d * rnd(6, 26), y: GROUND_Y + rnd(-6, 3), vx: -d * rnd(0.2, 1), vy: -rnd(0.1, 0.5), life: rnd(16, 26), size: 16, to: 42, ratio: 0.5, tint: 0xa8f4ec, alpha: 0.36, smoke: true }); this.drop(q.x - d * 14, GROUND_Y - 2, -d * rnd(0.4, 1.8), -rnd(1, 2.6), T.pale, 18); }
  }

  // ── 畫面 ──
  private radius(q: Projectile): number { return Math.min(20, 16 + q.age); }
  draw(s: MatchState, cam: number): void {
    this.cam = cam; this.used = 0;
    for (const f of s.f) { const c = this.charging(f); if (c) this.charge(c.kind, c.x, c.y, f.facing, c.p); }
    for (const q of s.shots) { if (q.kind === 'thunder') this.thunder(q); else if (q.kind === 'tide') this.tide(q); }
    for (let i = this.used; i < this.pool.length; i++) this.pool[i].setVisible(false);
  }
  /** 拳面／掌心聚氣：原圖縮小後逐步長大 */
  private charge(k: Kind, x: number, y: number, dir: 1 | -1, p: number): void {
    const T = TONE[k], r = 8 + 11 * p;
    this.put({ tex: VFX.glow, x, y, w: r * 5.5, tint: T.deep, alpha: 0.8, add: true }); this.put({ tex: VFX.glow, x, y, w: r * 2.6, tint: T.main, alpha: 0.9, add: true });
    if (k === 'tide') this.put({ tex: waveBody('rin'), x, y, w: r * 2, rot: this.t * 0.3 * dir, flip: dir < 0 });
    else this.put({ tex: waveBody('rex'), x: x + dir * 10, y, w: r * 3.4, h: r * 2.3, flip: dir < 0, ox: 0.8, live: 1 });
    this.put({ tex: VFX.ring, frame: Math.floor(this.t * 1.5) % RINGS, x, y, w: r * 2.5, h: r * 1.1, rot: this.t * 0.2 * dir, tint: k === 'tide' ? VIOLET : T.pale, add: true });
    this.put({ tex: VFX.glow, x, y, w: r * 1.5, alpha: this.fx.quiet ? 0.4 : 0.85, add: true });
  }
  private thunder(q: Projectile): void {
    const T = TONE.thunder, x = q.x, y = GROUND_Y + q.y, d = q.dir, quiet = this.fx.quiet, tex = waveBody('rex');
    // 離手後由拳面大小迅速拉長；箭頭尖端對準判定前緣
    const w = Math.min(152, 44 + q.travel), h = w * (quiet ? 0.66 : 0.66 + 0.04 * Math.sin(q.age * 0.57)), tip = x + d * shotSkill({ kind: 'thunder', move: '' }).r, ox = 0.99;
    this.put({ tex: VFX.glow, x: x - d * w * 0.4, y, w: w * 1.5, h: h * 1.5, tint: T.deep, alpha: quiet ? 0.4 : 0.7, add: true });
    this.put({ tex: VFX.glow, x: x - d * w * 0.3, y: GROUND_Y + 3, w: w * 1.2, h: 13, tint: T.main, alpha: 0.45, add: true });
    // 高速拖尾：兩層拉長的殘影
    if (!quiet) for (const [i, a] of [[2, 0.2], [1, 0.38]] as const) this.put({ tex, x: tip - d * Math.min(q.travel, i * 15), y, w: w * (1 + i * 0.16), h: h * (0.92 - i * 0.1), flip: d < 0, ox, alpha: a, add: true, live: 1 });
    this.put({ tex, x: tip, y, w, h, flip: d < 0, ox, live: quiet ? 0.3 : 0.75 });
    this.put({ tex: VFX.glow, x: x - d * 4, y, w: 46 + 8 * Math.sin(this.t * 1.1), h: 26, tint: T.pale, alpha: quiet ? 0.35 : 0.8, add: true });
  }
  private tide(q: Projectile): void {
    const T = TONE.tide, x = q.x, y = GROUND_Y + q.y, d = q.dir, quiet = this.fx.quiet, r = this.radius(q), rot = q.age * (quiet ? 0.06 : 0.205) * d, tex = waveBody('rin');
    this.put({ tex: VFX.glow, x, y, w: r * 4, tint: T.deep, alpha: quiet ? 0.4 : 0.65, add: true });
    this.put({ tex: VFX.glow, x, y: GROUND_Y + 3, w: r * 3, h: 13, tint: T.main, alpha: 0.5, add: true });
    if (!quiet) this.ribbons(q, r);
    if (!quiet) for (const [i, a] of [[2, 0.16], [1, 0.3]] as const) this.put({ tex, x: x - d * Math.min(q.travel, i * 11), y, w: r * (2 - i * 0.2), rot: rot - i * 0.4 * d, flip: d < 0, alpha: a });
    this.put({ tex, x, y, w: r * 2, rot, flip: d < 0 });
    // 環繞水輪的紫色與青色光帶
    const fr = Math.floor(q.age * 0.8);
    this.put({ tex: VFX.ring, frame: fr % RINGS, x, y, w: r * 2.5, rot: rot * 0.4, tint: VIOLET, add: true, flip: d < 0 });
    this.put({ tex: VFX.ring, frame: (fr + 6) % RINGS, x, y, w: r * 2.36, rot: rot * 0.4, tint: T.main, alpha: 0.85, add: true, flip: d < 0 });
    this.put({ tex: VFX.ring, frame: (fr + 3) % RINGS, x, y, w: r * 2.8, h: r * 0.9, rot: d * (0.5 + 0.25 * Math.sin(q.age * 0.08)), tint: VIOLET, alpha: 0.9, add: true, flip: d < 0 });
    this.put({ tex: VFX.glow, x, y, w: r * (0.9 + 0.12 * Math.sin(this.t * 0.7)), tint: T.pale, alpha: quiet ? 0.3 : 0.6, add: true });
  }
  /** 拖在水輪後方的兩道能量光帶：沿飛過的路徑畫出交錯的連續曲線 */
  private ribbons(q: Projectile, r: number): void {
    const { speed } = skills.rin, n = 22, step = 0.9;
    const at = (a: number, s: number): [number, number] => [q.x - q.dir * (q.age - a) * speed, GROUND_Y + q.y + s * Math.sin(a * 0.3) * r * 0.72];
    for (const s of [1, -1]) for (let i = 0; i < n; i++) {
      const a = q.age - i * step; if (a < 0) break;
      const [x, y] = at(a, s), [x2, y2] = at(a - step, s), k = 1 - i / n;
      for (const [h, tint, alpha] of [[9, s > 0 ? VIOLET : TONE.tide.main, 0.5], [3.4, s > 0 ? 0xf0d8ff : TONE.tide.pale, 0.9]] as const) this.put({ tex: VFX.glow, x: (x + x2) / 2, y: (y + y2) / 2, w: Math.hypot(x - x2, y - y2) * 3.2, h: h * (0.4 + 0.6 * k), rot: Math.atan2(y - y2, x - x2), tint, alpha: alpha * k, add: true });
    }
  }
  private put(o: Put): void {
    if (!this.scene.textures.exists(o.tex)) return;
    let im = this.pool[this.used++];
    if (!im) { im = this.scene.add.image(0, 0, o.tex); this.pool.push(im); this.layer.add(im); }
    const f = im.setTexture(o.tex, o.frame).frame;
    if (o.live !== undefined && this.live) im.setPipeline(this.live).setTint(Phaser.Display.Color.GetColor(0, Math.round(o.live * 255), 0)); else { im.resetPipeline(); im.setTint(o.tint ?? 0xffffff); }
    im.setVisible(true).setBlendMode(o.add ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL).setFlipX(o.flip ?? false).setOrigin(o.flip ? 1 - (o.ox ?? 0.5) : o.ox ?? 0.5, 0.5).setPosition(o.x - this.cam, o.y)
      .setScale(o.w / f.width, (o.h ?? (o.w * f.height) / f.width) / f.height).setRotation(o.rot ?? 0).setAlpha(o.alpha ?? 1);
  }
}
