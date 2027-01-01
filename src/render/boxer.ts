import Phaser from 'phaser';
import type { FighterState, MatchState, SimEvent } from '../core/types';
import { GROUND_Y } from '../data/constants';
import { windLevel } from '../core/wind';
import { VERDICT_FX } from '../data/diego';
import { moveOf } from '../data/moves';
import { IMPACT_TEX } from '../services/assets';
import type { ChiView } from './chi';
import type { ScreenShake } from './shake';
import { RINGS, VFX } from './vfxtex';

/** DIEGO 的拳風配色；招名筆刷共用 */
export const BOXER_TONE = { brush: ['#8a2404', '#ff8a1e'], ink: '#3a0e02', glow: '#ffd98a' } as const;
const DEEP = 0xc8420a, MAIN = 0xff9a2e, PALE = 0xfff0c8, TINTS = [0xffffff, PALE, MAIN];
/** 特效圖集的列：直拳拳風、貼地震波、上勾拳勢、閃步殘影、命中爆發、鬥氣火環、終結爆發；每列九格 */
const FX = { jab: 0, quake: 1, rise: 2, slip: 3, burst: 4, aura: 5, finale: 6 } as const, N = 9;
/** 極限迴旋拳各等級的命中特效大小 */
const SPIN = [96, 116, 138, 184] as const;
const rnd = Phaser.Math.FloatBetween;
interface Put { tex: string; frame?: number; x: number; y: number; w: number; h?: number; rot?: number; tint?: number; alpha?: number; flip?: boolean; add?: boolean }
/** who：跟著該角色移動，x、y 為相對位置（x 以面向為正） */
interface Once { row: number; x: number; y: number; w: number; dir: 1 | -1; t: number; life: number; rot: number; who?: 0 | 1; back: boolean }

/** DIEGO 的拳擊演出：素材包的七組獨立特效，加上光暈與粒子。鬥氣火環循環播放，其餘由招式步數或命中事件各觸發一次；不參與任何判定。 */
export class BoxerView {
  readonly back: Phaser.GameObjects.Container; readonly front: Phaser.GameObjects.Container;
  dark = 0;
  private readonly pool: Phaser.GameObjects.Image[] = []; private used = 0; private t = 0; private cam = 0; private once: Once[] = [];
  constructor(private readonly scene: Phaser.Scene, private readonly fx: ChiView, private readonly shake: ScreenShake) { this.back = scene.add.container(0, 0); this.front = scene.add.container(0, 0); }
  clear(): void { this.dark = 0; this.once = []; }
  private play(row: number, x: number, y: number, w: number, dir: 1 | -1, life: number): void { this.once.push({ row, x, y, w, dir, t: 0, life, rot: 0, back: false }); }
  private ride(who: 0 | 1, f: FighterState, row: number, x: number, y: number, w: number, life: number, o: { rot?: number; back?: boolean } = {}): void { this.once.push({ row, x, y, w, dir: f.facing, t: 0, life, rot: (o.rot ?? 0) * f.facing, who, back: o.back ?? false }); }

  react(e: SimEvent, s: MatchState): void {
    switch (e.type) {
      case 'roundStart': this.clear(); break;
      case 'boost': if (s.f[e.who].char === 'diego') { const f = s.f[e.who]; this.ring(f.x, GROUND_Y + f.y - 74, 20, e.used ? 90 : 170, 18, MAIN); this.sparks(f.x, GROUND_Y + f.y - 74, e.used ? 10 : 24, 5); } break;
      case 'hit': {
        const a = s.f[e.attacker]; if (a.char !== 'diego' || e.area) break;
        const m = moveOf(a.char, e.move), swing = m.id === 'diego_drop' || m.id === 'diego_counter'; if (m.kind === 'normal' && !swing) break;
        const sup = m.kind === 'super', end = sup && e.last && !m.lockTo, lv = m.art?.id === 's5' ? Number(m.id[9]) : 0;      // 突進的首擊不算終結
        if (end) { const fy = m.rush ? GROUND_Y - 92 : e.y - 6; this.play(FX.finale, e.x, fy, m.rush ? 270 : 200, a.facing, 27); this.fx.gust(e.x, 12, 4); }
        else this.play(FX.burst, e.x, e.y, lv ? SPIN[lv - 1] : sup ? 78 : swing ? 84 : (e.last ? 104 : 74) * (m.art?.ver === 'EX' ? 1.15 : 1), a.facing, 15);
        this.sparks(e.x, e.y, end ? 34 : lv === 4 ? 18 : 7, end ? 7 : 4);
        if (sup) this.shake.hit(end ? 7.5 : 1.8, end ? 18 : 5); else if (lv === 4) this.shake.hit(4.5, 12);
        break;
      }
      default: break;
    }
  }
  private ring(x: number, y: number, size: number, to: number, life: number, tint: number, ratio = 1): void { this.fx.parts.emit({ tex: VFX.wave, x, y, life, size, to, ratio, tint, alpha: 0.8 }); }
  private sparks(x: number, y: number, n: number, v: number): void { this.fx.sparkle(x, y, n, v, TINTS, 15); }

  tick(s: MatchState): void {
    this.t++; let want = 0; const live = s.hitstop === 0 && s.freeze === 0;
    if (s.hitstop === 0) { for (const o of this.once) o.t++; this.once = this.once.filter((o) => o.t < o.life); }
    s.f.forEach((f, n) => {
      const m = f.char === 'diego' && f.state === 'attack' && f.move ? moveOf(f.char, f.move) : null; if (!m) return;
      const i = n as 0 | 1, y = GROUND_Y + f.y, k = f.moveT, big = m.art?.ver === 'EX' || m.id.endsWith('+') ? 1.18 : 1, id = m.art?.id;
      if (m.kind === 'super') {
        want = Math.max(want, m.rush && k > m.rush.free ? 0.2 : 0.62);
        if (m.rush) this.shake.focus(f.x + 24 * f.facing - this.cam, k < 28 ? 1.1 : 1.03);
        else if (k <= m.startup) this.fx.inhale(f.x, y - 74, 4, 40, 130, 16, TINTS);
      }
      if (!live) return;
      if (id === 's1' && k === m.startup - 3) this.ride(i, f, FX.jab, 18, -96, 185 * big, 20, { back: true });
      if (m.id === 'diego_step' && k === m.startup - 2) this.ride(i, f, FX.jab, 24, -104, 130, 15, { back: true });
      if (id === 's2' && k === m.startup - 3) this.ride(i, f, FX.quake, 22, -40, 165 * big, 20);
      if (id === 's3' && k === m.startup - 1) this.ride(i, f, FX.rise, -12, -78, 165 * big, 21, { back: true });
      if (id === 's4' && k === 4) this.ride(i, f, FX.slip, -34, -74, 165 * big, 17, { back: true });
      if (m.id === 'diego_sp1') {
        const at = k - m.startup; if (k === 4 || at === -1 || at === 9) this.ride(i, f, FX.jab, 14, k === 4 ? -76 : -106, 165, 15, { back: true });
        if (at === 53) this.ride(i, f, FX.rise, -12, -76, 185, 21, { back: true });
      }
      if (m.id === 'diego_sp2_rush' && k === VERDICT_FX.rise - 3) this.ride(i, f, FX.rise, -8, -78, 195, 22, { back: true });
      if (m.focus && k <= m.startup) { this.fx.inhale(f.x, y - 70, 1, 30, 90, 16, TINTS); if (this.t % 12 === 0) this.ring(f.x, y - 2, 30, 110, 16, MAIN, 0.2); }
      if (m.lockTo || (m.rush && m.kind === 'super' && k < m.rush.free)) this.fx.parts.emit({ tex: VFX.streak, x: f.x - 20 * f.facing, y: y - rnd(20, 110), vx: -f.facing * rnd(1, 3), vy: 0, life: rnd(8, 14), size: rnd(16, 34), to: 4, ratio: 0.12, along: true, tint: TINTS[this.t % 3] });
    });
    this.dark += (want - this.dark) * (want > this.dark ? 0.4 : 0.06); if (this.dark < 0.01 && !want) this.dark = 0;
  }

  draw(s: MatchState, cam: number, sprites: readonly Phaser.GameObjects.Image[]): void {
    this.cam = cam; this.used = 0; const q = this.fx.quiet ? 0.5 : 1;
    s.f.forEach((f, i) => {
      if (f.char !== 'diego') return;
      const m = f.state === 'attack' && f.move ? moveOf(f.char, f.move) : null;
      // 鬥氣儲存中：腳邊一圈火光
      if (f.boost) this.put({ tex: VFX.ring, frame: Math.floor(this.t / 2) % RINGS, x: f.x, y: GROUND_Y + f.y - 1, w: 92, h: 16, tint: MAIN, alpha: 0.7 * q, add: true }, this.back);
      // 蓄力重拳：等級越高，身邊的光越強；正在出別的招時不顯示
      const lv = f.wind && f.wind.n > 0 ? windLevel(f) : 0;
      if (lv && !m) this.put({ tex: VFX.glow, x: f.x + 16 * f.facing, y: GROUND_Y + f.y - 86, w: 50 + 22 * lv + 6 * Math.sin(this.t / 3), tint: MAIN, alpha: (0.25 + 0.14 * lv) * q, add: true }, this.back);
      if (!m) return;
      if (m.focus && f.moveT <= m.startup) {
        const u = Math.min(1, f.charge / m.focus);
        this.put({ tex: VFX.glow, x: f.x, y: GROUND_Y + f.y - 70, w: 120 + 60 * u, h: 170, tint: DEEP, alpha: (0.3 + 0.5 * u) * q, add: true }, this.back);
        this.put({ tex: IMPACT_TEX, frame: FX.aura * N + (Math.floor(this.t / 3) % N), x: f.x, y: GROUND_Y + f.y - 68, w: 190, alpha: 0.6 + 0.4 * u, flip: f.facing === -1 }, this.back);
      }
      const fast = m.motion && m.kind !== 'normal' && f.moveT >= m.motion.from && f.moveT <= m.motion.to;
      if (fast) for (let k = 3; k > 0; k--) this.ghost(sprites[i], -k * (m.kind === 'super' ? 12 : 9) * f.facing, (0.38 - 0.1 * k) * q);
    });
    for (const o of this.once) {
      const f = o.who === undefined ? null : s.f[o.who];
      this.put({ tex: IMPACT_TEX, frame: o.row * N + Math.min(N - 1, Math.floor((o.t * N) / o.life)), x: f ? f.x + o.x * o.dir : o.x, y: f ? GROUND_Y + f.y + o.y : o.y, w: o.w, flip: o.dir === -1, rot: o.rot }, o.back ? this.back : this.front);
    }
    for (let i = this.used; i < this.pool.length; i++) this.pool[i].setVisible(false);
  }
  private image(tex: string, frame: string | number | undefined, add: boolean, to: Phaser.GameObjects.Container): Phaser.GameObjects.Image {
    let im = this.pool[this.used++]; if (!im) { im = this.scene.add.image(0, 0, tex); this.pool.push(im); }
    im.setTexture(tex, frame).setVisible(true).setBlendMode(add ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL); to.add(im); return im;
  }
  private ghost(sp: Phaser.GameObjects.Image, dx: number, alpha: number): void {
    this.image(sp.texture.key, sp.frame.name, false, this.back).setFlipX(sp.flipX).setOrigin(sp.originX, sp.originY).setRotation(0).setScale(sp.scaleX, sp.scaleY).setPosition(sp.x + dx, sp.y).setTintFill(MAIN).setAlpha(alpha);
  }
  private put(o: Put, to = this.front): void {
    if (!this.scene.textures.exists(o.tex)) return;
    const im = this.image(o.tex, o.frame, o.add ?? false, to), f = im.frame;
    im.setFlipX(o.flip ?? false).setOrigin(0.5).setPosition(o.x - this.cam, o.y).setScale(o.w / f.width, (o.h ?? (o.w * f.height) / f.width) / f.height).setRotation(o.rot ?? 0).setTint(o.tint ?? 0xffffff).setAlpha(o.alpha ?? 1);
  }
}
