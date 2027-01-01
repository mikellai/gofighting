import Phaser from 'phaser';
import { rushAt } from '../core/rush';
import type { FighterState, MatchState, SimEvent } from '../core/types';
import { GROUND_Y } from '../data/constants';
import { moveOf } from '../data/moves';
import { PULSE_TEX } from '../services/assets';
import { settings } from '../services/settings';
import { ParticlePool } from './particles';
import type { ScreenShake } from './shake';
import { ARC_FRAMES, bakeVfx, BOLTS, RINGS, VFX } from './vfxtex';

const TAU = Math.PI * 2;
/** 蒼雷彈圖的球心與每單位像素（來源圖放大兩倍，倍率同招式圖集） */
const ORB = { cx: 76.5 / 114, cy: 45 / 92, scale: 1 / (2.757 * 2) };
/** 蒼雷轟滅砲的掌心位置與長度 */
const CANNON = { x: 64, y: -77, len: 400, h: 66 };
const BLUE = 0x2f9cff, SKY = 0x5cc8ff, ICE = 0xb8f2ff, DEEP = 0x1c4cff;
const rnd = Phaser.Math.FloatBetween;
type Put = { tex: string; frame?: string | number; x: number; y: number; w: number; h?: number; rot?: number; tint?: number; alpha?: number; flip?: boolean; ox?: number; oy?: number; add?: boolean };

/** KENJI 的蒼雷演出（蒼雷彈、雷氣凝聚、震地雷掌、兩招超必殺），並提供粒子、氣流與防禦光環給其他超必殺共用。本體位置取自模擬狀態，暫停與停頓時一起停住；粒子不參與任何傷害判定。 */
export class ChiView {
  /** 角色後方：全身雷氣；前方：煙塵、飛行物、光束、火花 */
  readonly back: Phaser.GameObjects.Container; readonly front: Phaser.GameObjects.Container;
  readonly parts: ParticlePool;
  /** 舞台壓暗程度 0～1 */
  dark = 0;
  private readonly bodies: Phaser.GameObjects.Container; private readonly lights: Phaser.GameObjects.Container; private readonly backLights: Phaser.GameObjects.Container;
  private readonly pool: Phaser.GameObjects.Image[] = [];
  private used = 0; private t = 0; private cam = 0; private behind = false;

  constructor(private readonly scene: Phaser.Scene, private readonly shake: ScreenShake) {
    bakeVfx(scene);
    const c = (...k: Phaser.GameObjects.GameObject[]): Phaser.GameObjects.Container => scene.add.container(0, 0, k);
    const smoke = c(), sparks = c(); this.bodies = c(); this.lights = c(); this.backLights = c();
    this.back = c(this.backLights); this.front = c(smoke, this.bodies, this.lights, sparks);
    this.parts = new ParticlePool(scene, smoke, sparks);
  }
  get count(): number { return this.parts.count; }
  get quiet(): boolean { return settings.value.reduceFlash; }
  /** 依設定減量後的粒子數 */
  n(k: number): number { return this.quiet ? Math.ceil(k * 0.3) : k; }
  clear(): void { this.parts.clear(); this.dark = 0; }

  // ── 事件 ──
  react(e: SimEvent, s: MatchState): void {
    switch (e.type) {
      case 'launch': if (e.kind === 'pulse') { this.sparkle(e.x, e.y, 12, 3.4, [ICE, SKY, 0xffffff], 13); this.wave(e.x, e.y, 14, 44, 12, SKY); } break;
      case 'hit': case 'block': this.strike(e, s); break;
      case 'clash': this.wave(e.x, e.y, 24, 150, 18, ICE); this.wave(e.x, e.y, 10, 90, 14, 0xffffff); this.sparkle(e.x, e.y, 26, 6, [0xffffff, ICE, SKY], 18); this.arcs(e.x, e.y, 4, 60); this.shake.hit(2.4, 8); break;
      case 'crush': if (s.f[e.attacker].char === 'kenji') this.quake(e.x, 1.2); break;
      case 'bounce': { if (e.floor) break; const d = s.f[e.who].x > 300 ? 1 : -1; this.parts.emit({ tex: VFX.wave, x: e.x + d * 14, y: e.y, life: 18, size: 20, to: 78, ratio: 2, tint: ICE }); this.sparkle(e.x + d * 14, e.y, 20, 5, [0xffffff, ICE, 0xffd8b0], 18); this.arcs(e.x, e.y, 3, 60); this.shake.hit(5, 12); break; }
      case 'boost': {
        if (s.f[e.who].char !== 'kenji') break;
        const f = s.f[e.who], y = GROUND_Y + f.y - 78;
        this.wave(f.x, y, 30, e.used ? 110 : 210, 20, SKY); this.sparkle(f.x, y, e.used ? 12 : 30, e.used ? 4 : 7, [0xffffff, ICE, SKY], 20); this.arcs(f.x, y, e.used ? 3 : 6, 74);
        if (!e.used) { this.gust(f.x, 12, 3.6); this.shake.hit(2.4, 9); }
        break;
      }
      case 'moveStart': {
        const f = s.f[e.who]; if (f.char !== 'kenji') break;
        if (e.move.startsWith('kenji_s4_')) this.gust(f.x, 6, 2);
        break;
      }
      case 'roundStart': this.clear(); break;
      default: break;
    }
  }
  private wave(x: number, y: number, size: number, to: number, life: number, tint: number, ratio = 1): void { this.parts.emit({ tex: VFX.wave, x, y, life, size, to, ratio, tint, alpha: 0.8 }); }
  private arcs(x: number, y: number, n: number, size: number): void { for (let i = 0; i < this.n(n); i++) { const a = rnd(0, TAU); this.arc(x + Math.cos(a) * size * 0.4, y + Math.sin(a) * size * 0.4, size * rnd(0.6, 1.1), a, rnd(5, 11)); } }
  private arc(x: number, y: number, size: number, rot: number, life: number): void { this.parts.emit({ tex: VFX.arc, frame: Math.floor(rnd(0, ARC_FRAMES)), x, y, rot, life, size, alpha: this.quiet ? 0.4 : 0.95, flip: rnd(0, 1) < 0.5 }); }
  /** 命中與防禦：飛行物、EX、超必殺與震地雷掌各有加成；普通技沿用共用特效 */
  private strike(e: Extract<SimEvent, { type: 'hit' | 'block' }>, s: MatchState): void {
    const a = s.f[e.attacker]; if (a.char !== 'kenji' || e.area) return;
    const m = moveOf(a.char, e.move); if (m.kind === 'normal') return;
    const block = e.type === 'block', sup = m.kind === 'super', last = e.type === 'hit' && e.last, big = last && (sup || m.art?.ver === 'EX');
    if (block) { this.wave(e.x, e.y, 18, 62, 13, ICE); this.sparkle(e.x, e.y, 9, 3.4, [ICE, 0xffffff, BLUE], 15); return; }
    this.wave(e.x, e.y, 18, big ? 230 : last ? 120 : 70, big ? 22 : 13, SKY); this.sparkle(e.x, e.y, big ? 40 : last ? 20 : 9, big ? 8 : 4.6, [0xffffff, ICE, SKY], big ? 24 : 15); this.arcs(e.x, e.y, big ? 7 : 2, big ? 110 : 54);
    if (m.art?.id === 's4') this.quake(e.x, m.id.includes('_2') || big ? 1.1 : 0.7);
    if (sup) this.shake.hit(last ? 8 : 2.6, last ? 18 : 6);
    if (m.rush && last) this.quake(e.x, 1.7);
  }
  /** 掌擊與落雷打在地面：貼地光環、裂電與塵土 */
  private quake(x: number, k: number): void {
    const y = GROUND_Y + 2;
    this.parts.emit({ tex: VFX.wave, x, y, life: 22, size: 30, to: 190 * k, ratio: 0.14, tint: ICE, alpha: 0.9 }); this.parts.emit({ tex: VFX.glow, x, y: y - 6, life: 14, size: 130 * k, to: 60, ratio: 0.5, tint: BLUE, alpha: this.quiet ? 0.35 : 0.8 });
    for (let i = 0; i < this.n(5); i++) this.arc(x + rnd(-60, 60) * k, y - rnd(0, 10), rnd(50, 96) * k, rnd(-0.25, 0.25), rnd(8, 16));
    for (let i = 0; i < this.n(10); i++) { const v = (i % 2 ? 1 : -1) * rnd(0.6, 2.6); this.parts.emit({ tex: VFX.puff, x: x + v * 8, y: y - 3, vx: v, vy: -rnd(2, 4.4), ay: 0.26, life: rnd(18, 28), size: 6, to: 3, ratio: 1, tint: i % 3 ? 0x7f86a0 : 0xb8c8e0, alpha: 0.95, smoke: true }); }
    this.gust(x, 10, 3.6 * k); this.shake.hit(4.6 * k, 12);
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
  /** 砲擊發射中時回傳經過步數 */
  private firing(f: FighterState): number { const m = f.state === 'attack' && f.move === 'kenji_sp1' ? moveOf(f.char, f.move) : null; return m && f.moveT > m.startup && f.moveT <= m.startup + m.active ? f.moveT - m.startup : 0; }
  tick(s: MatchState): void {
    this.t++; let want = 0; const live = s.hitstop === 0;
    for (const f of s.f) {
      if (f.char !== 'kenji') continue;
      const y = GROUND_Y + f.y, m = f.state === 'attack' && f.move ? moveOf(f.char, f.move) : null;
      // 已凝聚：離開集氣動作後，雙手持續帶著小電弧
      if (f.boost && !m && f.state !== 'ko' && this.t % 7 === 0) { const low = f.crouching || f.state === 'crouch' ? 30 : 0, lead = this.t % 14 === 0; this.arc(f.x + (lead ? 30 : 4) * f.facing + rnd(-6, 6), y - (lead ? 96 : 84) + low + rnd(-7, 7), rnd(18, 28), rnd(0, TAU), rnd(5, 9)); }
      if (!m) continue;
      if (m.focus && f.moveT <= m.startup) {
        // 電弧已畫在九張專屬圖裡，這裡只補腳下的光圈
        if (this.t % 18 === 0) this.parts.emit({ tex: VFX.wave, x: f.x, y: GROUND_Y + 2, life: 20, size: 100, to: 30, ratio: 0.14, tint: SKY, alpha: 0.6 });
      }
      if (m.charge) { const lv = m.charge[f.boosted ? 'boosted' : 'levels'].filter((q) => f.charge >= q).length; if (this.t % (lv ? 4 : 9) === 0) this.arc(f.x - 30 * f.facing + rnd(-16, 16), y - rnd(96, 130), 30 + 16 * lv, rnd(0, TAU), 5); if (lv && live) this.inhale(f.x - 30 * f.facing, y - 112, lv, 20, 50, 10); }
      if (m.id === 'kenji_sp1') {
        want = Math.max(want, 0.62); const x = f.x + CANNON.x * f.facing;
        if (f.moveT <= m.startup) { this.inhale(f.x + (f.moveT < 6 ? 8 : 40) * f.facing, y - 78, 4, 50, 150, 16); this.shake.hit(1.2, 3); this.shake.focus(f.x + 60 * f.facing - this.cam, 1.08); }
        else if (this.firing(f)) {
          this.shake.hit(2, 3); for (let i = 0; i < this.n(4); i++) this.parts.emit({ tex: VFX.streak, x: x + rnd(0, 300) * f.facing, y: y + CANNON.y + rnd(-26, 26), vx: f.facing * rnd(8, 15), life: rnd(8, 15), size: rnd(30, 80), ratio: 0.07, along: true, tint: [0xffffff, ICE, SKY][i % 3] });
          if (this.t % 3 === 0) this.arc(x + rnd(20, 330) * f.facing, y + CANNON.y + rnd(-24, 24), rnd(60, 110), rnd(-0.4, 0.4), 4);
          if (this.t % 6 === 0) this.gust(f.x - 20 * f.facing, 4, 2.6);
        }
      } else if (m.kind === 'super') {
        want = Math.max(want, m.rush && f.moveT > m.rush.free ? 0.2 : 0.7);
        if (m.rush) {
          this.shake.focus(f.x + 24 * f.facing - this.cam, f.moveT < 66 ? 1.1 : f.moveT < 130 ? 1.04 : 1);
          const q = rushAt(m.rush, f.moveT); if (live && q.key[1] === 7) for (let i = 0; i < this.n(3); i++) this.parts.emit({ tex: VFX.streak, x: f.x + rnd(-20, 50) * f.facing, y: y - rnd(10, 120), vy: -rnd(3, 7), life: 10, size: rnd(30, 60), ratio: 0.08, along: true, tint: i % 2 ? ICE : SKY });
        } else if (this.t % 4 === 0) this.arc(f.x + rnd(-30, 30), y - rnd(20, 120), 60, rnd(0, TAU), 5);
      }
    }
    if (live && s.freeze === 0) for (const q of s.shots) if (q.kind === 'pulse') {
      this.parts.emit({ tex: VFX.streak, x: q.x - q.dir * rnd(8, 22), y: GROUND_Y + q.y + rnd(-9, 9), vx: q.dir * rnd(0.6, 2.4), vy: rnd(-0.3, 0.3), life: rnd(8, 15), size: rnd(10, 24), to: 4, ratio: 0.13, along: true, tint: this.t % 2 ? ICE : SKY });
      if (this.t % 5 === 0) this.arc(q.x - q.dir * 10, GROUND_Y + q.y + rnd(-10, 10), 34, rnd(-0.5, 0.5), 4);
    }
    // 瞬間壓暗，之後慢慢恢復
    this.dark += (want - this.dark) * (want > this.dark ? 0.4 : 0.06); if (this.dark < 0.01 && !want) this.dark = 0;
    this.parts.tick();
  }
  inhale(x: number, y: number, n: number, r0: number, r1: number, life: number, tints: readonly number[] = [SKY, ICE, 0xffffff, BLUE]): void {
    for (let i = 0; i < this.n(n); i++) { const a = rnd(0, TAU), r = rnd(r0, r1), L = life * rnd(0.7, 1.1), vx = (-Math.cos(a) * r) / L, vy = (-Math.sin(a) * r) / L; this.parts.emit({ tex: VFX.streak, x: x + Math.cos(a) * r, y: Math.min(GROUND_Y + 14, y + Math.sin(a) * r), vx: vx * 0.5, vy: vy * 0.5, ax: vx / L, ay: vy / L, life: L, size: rnd(8, 14) + r * 0.08, to: 6, ratio: 0.12, along: true, tint: tints[i % tints.length], fadeIn: 5 }); }
  }

  // ── 畫面 ──
  draw(s: MatchState, cam: number, sprites: readonly Phaser.GameObjects.Image[]): void {
    this.cam = cam; this.used = 0; const q = this.quiet ? 0.5 : 1;
    s.f.forEach((f, i) => {
      if (f.char !== 'kenji') return;
      const m = f.state === 'attack' && f.move ? moveOf(f.char, f.move) : null, y = GROUND_Y + f.y, p = m?.focus && f.moveT <= m.startup ? f.charge / m.focus : 0;
      if ((f.boost && !m?.focus) || m?.kind === 'super') this.halo(sprites[i], (m?.kind === 'super' ? 0.7 : 0.4 + 0.12 * Math.sin(this.t * 0.16)) * q);
      if (p) this.put({ tex: VFX.glow, x: f.x, y: GROUND_Y + 2, w: 80 + 70 * p, h: 18, tint: BLUE, alpha: 0.5 * p * q, add: true });
      const a = this.firing(f); if (a) this.cannon(f, y + CANNON.y, a, q);
    });
    for (const k of s.shots) {
      if (k.kind !== 'pulse') continue;
      const y = GROUND_Y + k.y, m = moveOf(s.f[k.owner].char, k.move), g = (m.art?.ver === 'EX' ? 1.3 : 1.05) * (k.wait ? 1.25 : 1) * (1 + 0.05 * Math.sin(this.t * 0.7));
      this.put({ tex: VFX.glow, x: k.x, y: GROUND_Y + 3, w: 70 * g, h: 11, tint: BLUE, alpha: 0.4 * q, add: true });
      // 出掌那一格已畫著光球，離手兩步後才換成飛行物本體
      if (k.age < 2) continue;
      this.put({ tex: VFX.glow, x: k.x, y, w: 86 * g, tint: DEEP, alpha: 0.7 * q, add: true });
      this.put({ tex: PULSE_TEX, x: k.x, y, w: 228 * ORB.scale * 1.25 * g, flip: k.dir === -1, ox: k.dir === 1 ? ORB.cx : 1 - ORB.cx, oy: ORB.cy });
      for (let i = 0; i < (m.hits.length - (k.seg ?? 0) > 1 ? 2 : 1); i++) this.put({ tex: VFX.ring, frame: (Math.floor(this.t / 1.5) + i * 5) % RINGS, x: k.x, y, w: 42 * g, h: 16 * g, rot: k.dir * (this.t * 0.05 + i * 1.5), tint: ICE, alpha: 0.8 * q, add: true });
    }
    for (let i = this.used; i < this.pool.length; i++) this.pool[i].setVisible(false);
    this.parts.draw(cam);
  }
  /** 光束：外層藍光、流動的青色條紋、白色核心，掌心與前端各有光環 */
  private cannon(f: FighterState, y: number, a: number, q: number): void {
    const d = f.facing, grow = Math.min(1, a / 5), fade = Math.min(1, (50 - a) / 6), h = CANNON.h * fade * (1 + 0.06 * Math.sin(this.t * 1.3)), x = f.x + CANNON.x * d, w = CANNON.len * grow, mid = x + (w / 2) * d;
    this.put({ tex: VFX.beam, frame: 0, x: mid, y, w, h: h * 1.7, tint: DEEP, alpha: 0.75 * q, add: true });
    // 兩段條紋首尾相接並向前流動
    for (let i = 0; i < 3; i++) { const o = ((this.t * 0.09 + i / 3) % 1), sw = w * 0.42; this.put({ tex: VFX.beam, frame: 1, x: x + d * (sw / 2 + o * (w - sw)), y: y + (i - 1) * h * 0.12, w: sw, h: h * 0.95, tint: i % 2 ? ICE : SKY, alpha: Math.sin(o * Math.PI) * 0.9 * q, flip: d === -1, add: true }); }
    this.put({ tex: VFX.beam, frame: 0, x: mid, y, w, h: h * 0.8, tint: SKY, alpha: 0.95 }); this.put({ tex: VFX.beam, frame: 0, x: mid, y, w, h: h * 0.42, alpha: 1 });
    this.put({ tex: VFX.glow, x: x + 4 * d, y, w: 96 * fade, tint: ICE, alpha: 0.8 * q, add: true });
    for (let i = 0; i < 3; i++) this.put({ tex: VFX.ring, frame: (this.t + i * 4) % RINGS, x: x + d * (14 + i * 34 + ((this.t * 3) % 34)), y, w: 26 * fade, h: (74 + i * 10) * fade, tint: ICE, alpha: 0.75 * q, add: true });
    this.put({ tex: VFX.glow, x: f.x + 150 * d, y: GROUND_Y + 3, w: 360, h: 26, tint: BLUE, alpha: 0.5 * q, add: true });
  }
  /** 沿角色輪廓略為外擴的藍色雷氣 */
  private halo(sp: Phaser.GameObjects.Image, alpha: number): void {
    this.behind = true;
    for (const [g, tint] of [[1.06, DEEP], [1.03, SKY]] as const) {
      const im = this.image(sp.texture.key, sp.frame.name, true);
      im.setFlipX(sp.flipX).setOrigin(sp.originX, sp.originY).setRotation(0).setScale(sp.scaleX * g, sp.scaleY * g).setPosition(sp.x - (0.5 - sp.originX) * sp.displayWidth * (g - 1) + rnd(-0.5, 0.5), sp.y - (0.5 - sp.originY) * sp.displayHeight * (g - 1)).setTintFill(tint).setAlpha(alpha);
    }
    this.behind = false;
  }
  private image(tex: string, frame: string | number | undefined, add: boolean): Phaser.GameObjects.Image {
    let im = this.pool[this.used++];
    if (!im) { im = this.scene.add.image(0, 0, tex); this.pool.push(im); }
    im.setTexture(tex, frame).setVisible(true).setBlendMode(add ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL); (this.behind ? this.backLights : add ? this.lights : this.bodies).add(im);
    return im;
  }
  private put(o: Put): void {
    if (!this.scene.textures.exists(o.tex)) return;
    const im = this.image(o.tex, o.frame, o.add ?? false), f = im.frame;
    im.setFlipX(o.flip ?? false).setOrigin(o.ox ?? 0.5, o.oy ?? 0.5).setPosition(o.x - this.cam, o.y).setScale(o.w / f.width, (o.h ?? (o.w * f.height) / f.width) / f.height).setRotation(o.rot ?? 0).setTint(o.tint ?? 0xffffff).setAlpha(o.alpha ?? 1);
  }
}
