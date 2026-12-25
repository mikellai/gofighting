import Phaser from 'phaser';
import { anchor } from '../core/chi.mjs';
import type { FighterState, MatchState, Projectile, ShotTag, SimEvent } from '../core/types';
import { GROUND_Y } from '../data/constants';
import { moveOf } from '../data/moves';
import { CHI_TEX, NOVA_TEX } from '../services/assets';
import { settings } from '../services/settings';
import { ParticlePool } from './particles';
import type { ScreenShake } from './shake';
import { bakeVfx, BOLTS, FLAMES, RINGS, useFlow, VFX } from './vfxtex';

const FLY = 63, BURST = { hit: 83, block: 43 }, TAU = Math.PI * 2;
/** nova.png 中球體的中心與直徑（像素），換算成 170 邏輯單位＝人物身高 142 的 1.2 倍 */
const NOVA = { cx: 1160 / 1536, cy: 522 / 1024, scale: 170 / 790 };
/** 雙掌中心位置：[出招後第幾步起, x, y]，相對腳底、面向右；中間值以線性補間 */
const PALMS: Record<string, readonly (readonly [number, number, number])[]> = {
  chi: [[0, 25, -100], [3, 36, -84], [5, 37, -84], [7, 57, -98], [8, 62, -99]],
  nova: [[0, 25, -100], [6, 36, -84], [11, 36, -84], [14, 56, -98], [16, 62, -99]],
};
const RED = 0xff3514, ORANGE = 0xff7a22, GOLD = 0xffc64a, PALE = 0xfff0c4, PINK = 0xff8cf0, BLUE = 0x2f9cff, ICE = 0xb8f2ff;
const rnd = Phaser.Math.FloatBetween;
/** 這裡只負責 KENJI 的兩種；其餘普通氣功波在 waves.ts */
const mine = (k: string | undefined): k is 'chi' | 'nova' => k === 'chi' || k === 'nova';
interface Burst { x: number; y: number; dir: 1 | -1; size: number; t: number }
type Put = { tex: string; frame?: string | number; x: number; y: number; w: number; h?: number; rot?: number; tint?: number; alpha?: number; flip?: boolean; ox?: number; add?: boolean; /** 畫在角色後方 */ behind?: boolean };

/** KENJI 兩招氣功波的全部演出，並提供粒子、氣流與防禦光環給其他超必殺共用。本體位置取自模擬狀態，暫停與停頓時一起停住；粒子與爆炸不參與任何傷害判定。 */
export class ChiView {
  /** 角色後方：超大氣功球與全身氣焰，雙掌與受擊動作才看得到；前方：煙塵、普通波、火花 */
  readonly back: Phaser.GameObjects.Container; readonly front: Phaser.GameObjects.Container;
  readonly parts: ParticlePool;
  /** 舞台壓暗程度 0～1 */
  dark = 0;
  private readonly bodies: Phaser.GameObjects.Container; private readonly lights: Phaser.GameObjects.Container; private readonly backBodies: Phaser.GameObjects.Container; private readonly backLights: Phaser.GameObjects.Container;
  private readonly pool: Phaser.GameObjects.Image[] = []; private readonly auras: Phaser.GameObjects.Image[]; private readonly balls: Phaser.GameObjects.Image[];
  private readonly setTime: (t: number) => void;
  private bursts: Burst[] = []; private used = 0; private t = 0;

  constructor(private readonly scene: Phaser.Scene, private readonly shake: ScreenShake) {
    bakeVfx(scene);
    const c = (...k: Phaser.GameObjects.GameObject[]): Phaser.GameObjects.Container => scene.add.container(0, 0, k);
    const smoke = c(), sparks = c(); this.bodies = c(); this.lights = c(); this.backBodies = c(); this.backLights = c();
    this.auras = scene.textures.exists(NOVA_TEX) ? [0, 1, 2, 3].map(() => scene.add.image(0, 0, VFX.glow).setVisible(false).setBlendMode(Phaser.BlendModes.ADD)) : [];
    this.balls = scene.textures.exists(NOVA_TEX) ? [0, 1].map(() => scene.add.image(0, 0, NOVA_TEX).setVisible(false)) : [];
    this.setTime = this.balls.length ? useFlow(scene, this.balls[0]) : () => { /* 沒有素材 */ };
    if (this.balls[1]) useFlow(scene, this.balls[1]);
    this.back = c(this.backBodies, ...this.balls, this.backLights, ...this.auras); this.front = c(smoke, this.bodies, this.lights, sparks);
    this.parts = new ParticlePool(scene, smoke, sparks);
  }
  get count(): number { return this.bursts.length + this.parts.count; }
  get quiet(): boolean { return settings.value.reduceFlash; }
  /** 依設定減量後的粒子數 */
  n(k: number): number { return this.quiet ? Math.ceil(k * 0.3) : k; }
  clear(): void { this.bursts = []; this.parts.clear(); this.dark = 0; }

  // ── 事件 ──
  react(e: SimEvent): void {
    if (e.type === 'launch') { if (e.kind === 'nova') this.novaLaunch(e.x, e.y, e.dir); else if (e.kind === 'chi') this.sparkle(e.x - e.dir * 6, e.y, 12, 3.2, [GOLD, PALE, RED], 13); }
    else if ((e.type === 'hit' || e.type === 'block') && mine(e.shot?.kind)) this.impact(e.type, e.x, e.y, e.shot!);
    else if (e.type === 'roundStart') this.clear();
  }
  private impact(type: 'hit' | 'block', x: number, y: number, { kind, dir }: ShotTag): void {
    if (kind === 'nova') { if (type === 'hit') this.novaHit(x + dir * 34, y, dir); else this.novaBlock(x + dir * 30, y, dir); return; }
    this.bursts.push({ x, y, dir, size: BURST[type], t: 0 });
    this.parts.emit({ tex: VFX.wave, x, y, life: 14, size: 20, to: type === 'hit' ? 120 : 66, tint: type === 'hit' ? GOLD : ICE, alpha: 0.7 });
    this.sparkle(x, y, type === 'hit' ? 20 : 9, type === 'hit' ? 5 : 3.4, type === 'hit' ? [GOLD, PALE, ORANGE] : [ICE, PALE, BLUE], 16);
  }
  sparkle(x: number, y: number, n: number, v: number, tints: number[], life: number): void {
    for (let i = 0; i < this.n(n); i++) { const a = rnd(0, TAU), s = rnd(0.35, 1) * v; this.parts.emit({ tex: VFX.streak, x: x + Math.cos(a) * 6, y: y + Math.sin(a) * 6, vx: Math.cos(a) * s, vy: Math.sin(a) * s, ay: 0.07, drag: 0.95, life: life * rnd(0.6, 1.3), size: rnd(8, 20) * (0.7 + v / 14), to: 4, ratio: 0.12, along: true, tint: tints[i % tints.length] }); }
  }
  bolt(x: number, y: number, size: number, rot: number, tint = 0xffffff, life = 5, v = 0): void {
    this.parts.emit({ tex: VFX.bolt, frame: Math.floor(rnd(0, BOLTS)), x, y, vx: Math.cos(rot) * v, vy: Math.sin(rot) * v, rot, life, size, tint, alpha: this.quiet ? 0.4 : 0.95, flip: rnd(0, 1) < 0.5 });
  }
  /** 貼地向兩側擴散的氣流與塵土 */
  gust(x: number, n: number, v: number): void {
    for (let i = 0; i < this.n(n); i++) {
      const s = i % 2 ? 1 : -1;
      this.parts.emit({ tex: VFX.puff, x: x + s * rnd(2, 16), y: GROUND_Y + rnd(-3, 4), vx: s * rnd(0.4, 1) * v, vy: rnd(-0.35, 0), drag: 0.94, life: rnd(18, 32), size: rnd(14, 24), to: rnd(38, 64), ratio: 0.42, tint: [0xc99aa0, 0xa77f98, 0xe0b098][i % 3], alpha: 0.3, smoke: true });
      if (i % 2) this.parts.emit({ tex: VFX.streak, x: x + s * 12, y: GROUND_Y + rnd(-4, 5), vx: s * rnd(1, 1.8) * v, drag: 0.93, life: 14, size: rnd(26, 52), ratio: 0.07, along: true, tint: 0xffd8b0, alpha: 0.5 });
    }
  }
  private novaLaunch(x: number, y: number, dir: 1 | -1): void {
    const hx = x - dir * 29;
    this.parts.emit({ tex: VFX.glow, x: hx, y, life: 9, size: this.quiet ? 120 : 250, to: 60, tint: PALE, alpha: this.quiet ? 0.45 : 1 });
    this.parts.emit({ tex: VFX.wave, x: hx, y, life: 16, size: 24, to: 110, ratio: 1.8, tint: GOLD, alpha: 0.8 });
    this.parts.emit({ tex: VFX.wave, x: hx, y, life: 20, size: 14, to: 70, ratio: 2.3, tint: RED, alpha: 0.8 });
    this.sparkle(hx, y, 34, 7.5, [PALE, GOLD, ORANGE], 18); this.gust(x, 14, 4.6);
    this.shake.hit(4, 10);
  }
  private novaHit(x: number, y: number, dir: 1 | -1): void {
    const P = this.parts, q = this.quiet;
    P.emit({ tex: VFX.glow, x, y, life: 8, size: q ? 180 : 380, to: 80, tint: PALE, alpha: q ? 0.4 : 0.9 });
    P.emit({ tex: VFX.glow, x, y, life: 34, size: 240, to: 360, tint: RED, alpha: q ? 0.3 : 0.55 });
    // 爆裂核心：chi 圖集的爆炸與 nova 的能量核心交疊
    for (const [i, s, e, r] of [[0, 90, 300, 0.2], [1, 60, 230, 1.1], [2, 40, 180, 2.3]] as const) P.emit({ tex: CHI_TEX, frame: 4, x, y, life: 20 + i * 4, size: s, to: e, ratio: 1, rot: r * dir, spin: 0.012 * (i % 2 ? -1 : 1), tint: i ? 0xffffff : 0xffd0a0, smoke: i < 2, alpha: i < 2 ? 1 : 0.5 });
    P.emit({ tex: VFX.core, x, y, life: 14, size: 100, to: 190, spin: 0.2 * dir, smoke: true });
    P.emit({ tex: CHI_TEX, frame: 5, x, y, life: 34, size: 120, to: 340, ratio: 1, spin: 0.01, alpha: 0.9 });
    // 環形衝擊波：正面兩道、斜切一道、貼地一道
    P.emit({ tex: VFX.wave, x, y, life: 22, size: 50, to: 400, tint: PALE, alpha: 0.85 }); P.emit({ tex: VFX.wave, x, y, life: 30, size: 20, to: 330, tint: ORANGE });
    P.emit({ tex: VFX.wave, x, y, life: 26, size: 60, to: 470, ratio: 0.16, rot: -0.2 * dir, tint: GOLD }); P.emit({ tex: VFX.wave, x, y: GROUND_Y + 2, life: 30, size: 60, to: 460, ratio: 0.12, tint: ORANGE, alpha: 0.8 });
    for (let i = 0; i < this.n(26); i++) { const a = (i / 26) * TAU + rnd(-0.1, 0.1), v = rnd(2.4, 6.4); P.emit({ tex: VFX.flame, frame: i % FLAMES, x: x + Math.cos(a) * 24, y: y + Math.sin(a) * 24, vx: Math.cos(a) * v, vy: Math.sin(a) * v, ay: -0.04, drag: 0.9, life: rnd(20, 34), size: rnd(50, 92), to: rnd(20, 46), rot: a + Math.PI }); }
    for (let i = 0; i < this.n(12); i++) { const a = rnd(0, TAU); this.bolt(x + Math.cos(a) * 56, y + Math.sin(a) * 56, rnd(70, 130), a, i % 3 ? PINK : 0xffffff, rnd(7, 16), 4); }
    for (let i = 0; i < this.n(10); i++) { const a = rnd(0, TAU); P.emit({ tex: VFX.puff, x: x + Math.cos(a) * 40, y: y + Math.sin(a) * 30, vx: Math.cos(a) * 1.2, vy: -rnd(0.3, 1), life: rnd(30, 44), size: 40, to: 100, tint: 0x4a2238, alpha: 0.5, fadeIn: 8, smoke: true }); }
    this.sparkle(x, y, 80, 10, [PALE, GOLD, ORANGE, RED], 26); this.gust(x, 22, 6);
    this.shake.hit(9, 18);
  }
  novaBlock(x: number, y: number, dir: 1 | -1): void {
    const P = this.parts, q = this.quiet;
    P.emit({ tex: VFX.glow, x, y, life: 14, size: q ? 110 : 230, to: 70, tint: ICE, alpha: q ? 0.4 : 0.95 }); P.emit({ tex: VFX.glow, x, y, life: 32, size: 190, to: 240, tint: BLUE, alpha: q ? 0.35 : 0.75 });
    // 護盾：面向來波的扁橢圓光環
    for (let i = 0; i < 3; i++) P.emit({ tex: VFX.wave, x: x - dir * i * 7, y, life: 26 + i * 5, size: 30 + i * 8, to: 78 + i * 24, ratio: 2, tint: [0xffffff, ICE, BLUE][i] });
    for (let i = 0; i < 2; i++) P.emit({ tex: VFX.ring, frame: i * 5, x, y, life: 30, size: 50, to: 110, ratio: 1.7, spin: 0.03 * (i ? -1 : 1), tint: ICE });
    P.emit({ tex: VFX.wave, x, y, life: 24, size: 40, to: 250, tint: BLUE, alpha: 0.7 });
    for (let i = 0; i < this.n(7); i++) { const a = rnd(0, TAU); this.bolt(x + Math.cos(a) * 34, y + Math.sin(a) * 50, rnd(44, 84), a, ICE, rnd(6, 13), 2); }
    this.sparkle(x, y, 42, 7, [0xffffff, ICE, BLUE], 20); this.gust(x, 14, 4.4);
    this.shake.hit(4.5, 11);
  }

  // ── 每步 ──
  private charging(f: FighterState): { kind: 'chi' | 'nova'; e: number; p: number; x: number; y: number } | null {
    const m = f.state === 'attack' && f.move ? moveOf(f.char, f.move) : null;
    if (!m || !mine(m.projectile) || f.emitted || f.moveT > m.startup) return null;
    const e = f.moveT - 1, L = PALMS[m.projectile]; let i = 0;
    while (i < L.length - 1 && L[i + 1][0] <= e) i++;
    const a = L[i], b = L[Math.min(i + 1, L.length - 1)], k = b[0] > a[0] ? (e - a[0]) / (b[0] - a[0]) : 0;
    // 停頓的 32 步也算進蓄力進度
    const held = m.freeze ? (e > m.freeze.at ? m.freeze.ticks : e === m.freeze.at ? m.freeze.ticks - this.freeze : 0) : 0;
    return { kind: m.projectile, e: e + held, p: (e + held) / (m.startup + (m.freeze?.ticks ?? 0)), x: f.x + (a[1] + (b[1] - a[1]) * k) * f.facing, y: GROUND_Y + f.y + a[2] + (b[2] - a[2]) * k };
  }
  private freeze = 0;
  tick(s: MatchState): void {
    this.t++; this.freeze = s.freeze;
    for (const b of this.bursts) b.t++; this.bursts = this.bursts.filter((b) => b.t < 14);
    let want = 0;
    for (const f of s.f) {
      const c = this.charging(f); if (!c) continue;
      if (c.kind === 'chi') { if (s.hitstop === 0) this.inhale(c.x, c.y, 1, 16, 44, 9); continue; }
      want = Math.max(want, 0.45 + 0.33 * c.p);
      const hx = c.x + f.facing * (4 + 26 * c.p);
      this.inhale(hx, c.y, 5, 60, 190, 20); this.shake.hit(0.5 + 1.1 * c.p, 3); this.shake.focus(f.x + 40 * f.facing - this.cam, 1 + 0.1 * c.p);
      if (this.t % 3 === 0) this.bolt(hx + rnd(-1, 1) * 40 * c.p, c.y + rnd(-1, 1) * 40 * c.p, 26 + 54 * c.p, rnd(0, TAU), this.t % 2 ? PINK : 0xffffff, 4);
      if (this.t % 7 === 0) { this.gust(f.x, 6, 2 + 2 * c.p); this.parts.emit({ tex: VFX.wave, x: f.x, y: GROUND_Y + 2, life: 18, size: 30, to: 150 + 90 * c.p, ratio: 0.14, tint: ORANGE, alpha: 0.6 }); }
      // 身上竄起的火星
      for (let i = 0; i < this.n(2); i++) this.parts.emit({ tex: VFX.streak, x: f.x + rnd(-34, 30), y: GROUND_Y - rnd(0, 90), vx: rnd(-0.2, 0.2), vy: -rnd(1.4, 3), life: rnd(12, 22), size: rnd(9, 18), ratio: 0.14, along: true, tint: i ? GOLD : ORANGE });
    }
    if (s.hitstop === 0 && s.freeze === 0) for (const q of s.shots) {
      if (q.kind === 'nova') { want = Math.max(want, 0.6); this.novaTrail(q); }
      else if (q.kind === 'chi') this.parts.emit({ tex: VFX.streak, x: q.x - q.dir * rnd(8, 20), y: GROUND_Y + q.y + rnd(-11, 11), vx: q.dir * rnd(0.6, 2.4), vy: rnd(-0.3, 0.3), life: rnd(8, 15), size: rnd(8, 20), to: 4, ratio: 0.13, along: true, tint: this.t % 2 ? GOLD : ORANGE });
    }
    // 瞬間壓暗，之後慢慢恢復
    this.dark += (want - this.dark) * (want > this.dark ? 0.4 : 0.05); if (this.dark < 0.01 && !want) this.dark = 0;
    this.parts.tick();
  }
  private cam = 0;
  inhale(x: number, y: number, n: number, r0: number, r1: number, life: number, tints: readonly number[] = [GOLD, ORANGE, PALE, PINK]): void {
    for (let i = 0; i < this.n(n); i++) { const a = rnd(0, TAU), r = rnd(r0, r1), L = life * rnd(0.7, 1.1), vx = (-Math.cos(a) * r) / L, vy = (-Math.sin(a) * r) / L; this.parts.emit({ tex: VFX.streak, x: x + Math.cos(a) * r, y: Math.min(GROUND_Y + 14, y + Math.sin(a) * r), vx: vx * 0.5, vy: vy * 0.5, ax: vx / L, ay: vy / L, life: L, size: rnd(8, 14) + r * 0.08, to: 6, ratio: 0.12, along: true, tint: tints[i % tints.length], fadeIn: 5 }); }
  }
  private novaTrail(q: Projectile): void {
    const y = GROUND_Y + q.y, d = q.dir;
    for (let i = 0; i < this.n(3); i++) this.parts.emit({ tex: VFX.flame, frame: (this.t + i) % FLAMES, x: q.x - d * rnd(40, 110), y: y + rnd(-54, 54), vx: d * rnd(1, 4), vy: rnd(-0.7, 0.4), life: rnd(13, 24), size: rnd(56, 104), to: 22, flip: d === -1, rot: rnd(-0.18, 0.18), alpha: 0.85 });
    for (let i = 0; i < this.n(5); i++) this.parts.emit({ tex: VFX.streak, x: q.x + d * rnd(-90, 50), y: y + rnd(-84, 84), vx: -d * rnd(1, 7), vy: rnd(-0.8, 0.8), life: rnd(8, 18), size: rnd(16, 46), to: 8, ratio: 0.08, along: true, tint: [GOLD, PALE, ORANGE][i % 3] });
    if (this.t % 2 === 0) { const a = rnd(0, TAU); this.bolt(q.x + Math.cos(a) * 78 + d * 10, y + Math.sin(a) * 78, rnd(50, 96), a + Math.PI / 2 + rnd(-0.5, 0.5), this.t % 4 ? PINK : 0xffffff, 4, 1); }
    this.gust(q.x - d * 10, 3, 2.8); this.shake.hit(1.1, 3);
  }

  // ── 畫面 ──
  draw(s: MatchState, cam: number, sprites: readonly Phaser.GameObjects.Image[]): void {
    this.cam = cam; this.freeze = s.freeze; this.used = 0; this.setTime(this.t / 60);
    this.auras.forEach((a) => a.setVisible(false)); this.balls.forEach((b) => b.setVisible(false));
    s.f.forEach((f, i) => {
      const c = this.charging(f); if (!c) return;
      if (c.kind === 'chi') { this.put({ tex: VFX.glow, x: c.x, y: c.y, w: 46 + 5 * c.e, tint: RED, alpha: 0.8, add: true }); this.cell(3, c.x + 3 * f.facing, c.y, f.facing, 36 + 5 * c.e); return; }
      this.aura(i, sprites[i], c.p); this.behind = true; this.chargeBall(c.x, c.y, f.facing, c.p); this.behind = false;
      this.put({ tex: VFX.glow, x: c.x, y: c.y, w: 40 + 70 * c.p, tint: ORANGE, alpha: 0.45, add: true });
    });
    let ball = 0;
    for (const q of s.shots) {
      const x = q.x, y = GROUND_Y + q.y;
      if (q.kind === 'nova') { this.behind = true; if (this.balls[ball]) this.nova(this.balls[ball++], x, y, q.dir, q.age); this.behind = false; continue; }
      if (q.kind !== 'chi') continue;
      this.put({ tex: VFX.glow, x, y, w: 92 + 8 * Math.sin(this.t * 0.5), tint: RED, alpha: 0.6, add: true });
      this.put({ tex: VFX.glow, x, y: GROUND_Y + 3, w: 84, h: 12, tint: RED, alpha: 0.35, add: true });
      this.cell(Math.floor(q.age / 3) % 3, x, y, q.dir, FLY);
    }
    for (const b of this.bursts) this.cell(b.t < 6 ? 4 : 5, b.x, b.y, b.dir, b.size);
    for (let i = this.used; i < this.pool.length; i++) this.pool[i].setVisible(false);
    this.parts.draw(cam);
  }
  private behind = false;
  private cell(frame: number, x: number, y: number, dir: 1 | -1, size: number): void { this.put({ tex: CHI_TEX, frame, x, y, w: size, h: size, flip: dir === -1, ox: dir === 1 ? anchor[frame] : 1 - anchor[frame] }); }
  private put(o: Put): void {
    if (!this.scene.textures.exists(o.tex)) return;
    let im = this.pool[this.used++];
    if (!im) { im = this.scene.add.image(0, 0, o.tex); this.pool.push(im); }
    const f = im.setTexture(o.tex, o.frame).frame; (this.behind ? (o.add ? this.backLights : this.backBodies) : o.add ? this.lights : this.bodies).add(im);
    im.setVisible(true).setBlendMode(o.add ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL).setFlipX(o.flip ?? false).setOrigin(o.ox ?? 0.5, 0.5).setPosition(o.x - this.cam, o.y)
      .setScale(o.w / f.width, (o.h ?? (o.w * f.height) / f.width) / f.height).setRotation(o.rot ?? 0).setTint(o.tint ?? 0xffffff).setAlpha(o.alpha ?? 1);
  }
  /** 沿角色輪廓、以身體中心外擴的紅金色氣焰 */
  private aura(who: number, sp: Phaser.GameObjects.Image, p: number): void {
    [RED, GOLD].forEach((tint, k) => {
      const a = this.auras[who * 2 + k]; if (!a) return;
      const g = (k ? 1.03 : 1.075) + 0.018 * Math.sin(this.t * (k ? 0.9 : 0.55)) + 0.03 * p;
      a.setTexture(sp.texture.key, sp.frame.name).setFlipX(sp.flipX).setOrigin(sp.originX, sp.originY).setScale(sp.scaleX * g, sp.scaleY * g).setPosition(sp.x - (0.5 - sp.originX) * sp.displayWidth * (g - 1) + rnd(-0.6, 0.6), sp.y - (0.5 - sp.originY) * sp.displayHeight * (g - 1)).setTintFill(tint).setAlpha(Math.min(1, 0.35 + 0.65 * p) * (this.quiet ? 0.5 : 0.85)).setVisible(true);
    });
  }
  /** 掌心能量球：nova.png 的核心反向旋轉交疊，白金中心、火焰漩渦與光環 */
  private chargeBall(x: number, y: number, dir: 1 | -1, p: number): void {
    const r = 7 + 45 * p * p + 2 * Math.sin(this.t * 0.8), cx = x + dir * (4 + 26 * p), t = this.t;
    this.put({ tex: VFX.glow, x: cx, y, w: r * 6.4, tint: RED, alpha: 0.75, add: true });
    this.put({ tex: VFX.glow, x: cx, y: GROUND_Y + 3, w: 90 + 190 * p, h: 14 + 12 * p, tint: ORANGE, alpha: 0.3 + 0.4 * p, add: true });
    this.put({ tex: VFX.core, x: cx, y, w: r * 2.3, rot: t * 0.21 * dir });
    this.put({ tex: VFX.core, x: cx, y, w: r * 2.75, rot: -t * 0.13 * dir, alpha: 0.35, add: true });
    for (let i = 0; i < 5; i++) { const a = t * 0.17 * dir + (i * TAU) / 5; this.put({ tex: VFX.flame, frame: i % FLAMES, x: cx + Math.cos(a) * r * 1.05, y: y + Math.sin(a) * r * 1.05, w: r * 1.9, rot: a + (dir * Math.PI) / 2 + Math.PI, alpha: 0.75, add: true }); }
    this.rings(cx, y, r * 2.9, dir, 3);
    this.put({ tex: VFX.glow, x: cx, y, w: r * 2.2, tint: GOLD, alpha: 0.6, add: true }); this.put({ tex: VFX.glow, x: cx, y, w: r * 1.2, alpha: this.quiet ? 0.5 : 0.9, add: true });
  }
  private rings(x: number, y: number, w: number, dir: 1 | -1, n: number): void {
    for (let i = 0; i < n; i++) this.put({ tex: VFX.ring, frame: (Math.floor(this.t / 1.5) + i * 4) % RINGS, x, y, w, h: w * (0.3 + 0.1 * Math.sin(this.t * 0.07 + i)), rot: dir * (this.t * 0.035 + (i * Math.PI) / n), tint: [GOLD, ORANGE, PALE][i % 3], add: true });
  }
  private nova(im: Phaser.GameObjects.Image, x: number, y: number, dir: 1 | -1, age: number): void {
    // 離手後數步內由掌心大小長到全尺寸，之後持續脈動
    const g = Math.min(1, 0.42 + age * 0.1), k = NOVA.scale * g * (1 + 0.028 * Math.sin(this.t * 0.64)), r = 85 * g;
    this.put({ tex: VFX.glow, x: x - dir * 20, y, w: r * 5, h: r * 4, tint: RED, alpha: this.quiet ? 0.4 : 0.7, add: true });
    this.put({ tex: VFX.glow, x, y: GROUND_Y + 4, w: r * 4, h: 30, tint: ORANGE, alpha: 0.65, add: true });
    im.setVisible(true).setFlipX(dir === -1).setOrigin(dir === 1 ? NOVA.cx : 1 - NOVA.cx, NOVA.cy).setPosition(x - this.cam, y).setScale(k * (1 + 0.02 * Math.sin(this.t * 0.37)), k);
    // 核心再疊一層旋轉的漩渦與光環
    this.put({ tex: VFX.core, x: x + dir * 12 * g, y, w: r * 1.75, rot: this.t * 0.16 * dir, alpha: 0.22, add: true });
    this.rings(x, y, r * 2.5, dir, 2);
    this.put({ tex: VFX.ring, frame: Math.floor(this.t) % RINGS, x: x + dir * 6, y, w: r * 0.8, h: r * 2.25, rot: 0.15 * dir, tint: GOLD, add: true });
    this.put({ tex: VFX.glow, x: x + dir * 16 * g, y, w: r * (1.15 + 0.12 * Math.sin(this.t * 0.9)), tint: PALE, alpha: this.quiet ? 0.3 : 0.5, add: true });
  }
}
