import Phaser from 'phaser';
import type { MatchState, SimEvent } from '../core/types';
import { GROUND_Y } from '../data/constants';
import { moveOf } from '../data/moves';
import { CRESCENT_AT, STORM } from '../data/victor';
import { SONIC_TEX } from '../services/assets';
import type { ChiView } from './chi';
import type { ScreenShake } from './shake';
import { RINGS, VFX } from './vfxtex';

/** VICTOR 的音速配色；招名筆刷共用 */
export const SONIC_TONE = { brush: ['#0c5a20', '#3fbf3a'], ink: '#04260c', glow: '#c8ff6a' } as const;
const DEEP = 0x1f8a2c, MAIN = 0x7be04a, PALE = 0xf0ffc0, TINTS = [0xffffff, PALE, MAIN];
/** 特效圖集的列：彈心、命中、上踢弧線、刃盾、十字彈、旋風、終結爆發；每列九格 */
const FX = { orb: 0, burst: 1, arc: 2, shield: 3, cross: 4, storm: 5, finale: 6 } as const, N = 9;
const rnd = Phaser.Math.FloatBetween;
interface Put { tex: string; frame?: number; x: number; y: number; w: number; h?: number; rot?: number; tint?: number; alpha?: number; flip?: boolean; add?: boolean }
interface Once { row: number; x: number; y: number; w: number; dir: 1 | -1; t: number; life: number }

/** VICTOR 的音速演出：素材包的七組獨立特效，加上光暈與粒子。循環組跟著飛行物與旋風播放，單次組由事件觸發；不參與任何判定。 */
export class SonicView {
  readonly back: Phaser.GameObjects.Container; readonly front: Phaser.GameObjects.Container;
  dark = 0;
  private readonly pool: Phaser.GameObjects.Image[] = []; private used = 0; private t = 0; private cam = 0; private once: Once[] = []; private arcs = [-1, -1];
  constructor(private readonly scene: Phaser.Scene, private readonly fx: ChiView, private readonly shake: ScreenShake) { this.back = scene.add.container(0, 0); this.front = scene.add.container(0, 0); }
  clear(): void { this.dark = 0; this.once = []; this.arcs = [-1, -1]; }
  private play(row: number, x: number, y: number, w: number, dir: 1 | -1, life: number): void { this.once.push({ row, x, y, w, dir, t: 0, life }); }

  react(e: SimEvent, s: MatchState): void {
    switch (e.type) {
      case 'roundStart': this.clear(); break;
      case 'launch': if (e.kind === 'sonic') { this.ring(e.x, e.y, 14, 52, 12, MAIN); this.sparks(e.x, e.y, 8, 3.2); } else if (e.kind === 'shield') { this.ring(e.x, GROUND_Y - 62, 30, 130, 16, PALE); this.sparks(e.x, GROUND_Y - 62, 10, 3); } break;
      case 'fuse': this.play(FX.burst, e.x, e.y, 130, e.dir, 18); this.ring(e.x, e.y, 20, 150, 18, PALE); this.sparks(e.x, e.y, 24, 6); this.fx.gust(e.x, 8, 3); break;
      case 'clash': if (s.f.some((f) => f.char === 'victor')) this.sparks(e.x, e.y, 14, 4.6); break;
      case 'boost': if (s.f[e.who].char === 'victor') { const f = s.f[e.who]; this.ring(f.x, GROUND_Y + f.y - 74, 20, e.used ? 90 : 170, 18, MAIN); this.sparks(f.x, GROUND_Y + f.y - 74, e.used ? 10 : 24, 5); } break;
      case 'hit': {
        const a = s.f[e.attacker]; if (a.char !== 'victor' || e.area) break;
        const m = moveOf(a.char, e.move); if (m.kind === 'normal') break;
        const sup = m.kind === 'super', end = sup && e.last && !m.lockTo, id = m.art?.id;      // 突進的首擊不算終結
        if (id === 's1') this.play(FX.burst, e.x, e.y, e.last ? 92 : 64, a.facing, 16); else if (id === 's4') this.play(FX.burst, e.x, e.y, e.last ? 140 : 88, a.facing, 18);
        else if (end) { this.play(FX.finale, e.x, e.y - 6, 230, a.facing, 27); this.fx.gust(e.x, 12, 4); }
        this.sparks(e.x, e.y, end ? 34 : 7, end ? 7 : 4);
        if (sup) this.shake.hit(end ? 7.5 : 1.8, end ? 18 : 5);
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
    s.f.forEach((f, i) => {
      const m = f.char === 'victor' && f.state === 'attack' && f.move ? moveOf(f.char, f.move) : null; if (!m) return;
      const y = GROUND_Y + f.y;
      if (m.kind === 'super') {
        want = Math.max(want, m.rush && f.moveT > m.rush.free ? 0.2 : 0.62);
        if (m.rush) this.shake.focus(f.x + 24 * f.facing - this.cam, f.moveT < 48 ? 1.1 : 1.03);
        else if (f.moveT <= m.startup) this.fx.inhale(f.x, y - 74, 4, 40, 130, 16, TINTS);
      }
      if (!live) return;
      // 上踢弧線：閃光翻月踢進入攻擊時一次；天空破滅閃的終結放大重用
      if (m.art?.id === 's2' && f.moveT === m.startup + 1 && this.arcs[i] !== f.attackId) { this.arcs[i] = f.attackId; this.play(FX.arc, f.x + 22 * f.facing, y - 84, m.art.ver === 'EX' || m.id.endsWith('+') ? 190 : 160, f.facing, 20); }
      if (m.rush && m.kind === 'super' && f.moveT === CRESCENT_AT) this.play(FX.arc, f.x + 26 * f.facing, y - 80, 270, f.facing, 26);
      if (m.focus) { this.fx.inhale(f.x, y - 70, 1, 30, 90, 16, TINTS); if (this.t % 12 === 0) this.ring(f.x, y - 2, 30, 110, 16, MAIN, 0.2); }
      if (m.lockTo || m.rush) this.fx.parts.emit({ tex: VFX.streak, x: f.x - 20 * f.facing, y: y - rnd(20, 110), vx: -f.facing * rnd(1, 3), vy: 0, life: rnd(8, 14), size: rnd(16, 34), to: 4, ratio: 0.12, along: true, tint: TINTS[this.t % 3] });
    });
    this.dark += (want - this.dark) * (want > this.dark ? 0.4 : 0.06); if (this.dark < 0.01 && !want) this.dark = 0;
  }

  draw(s: MatchState, cam: number, sprites: readonly Phaser.GameObjects.Image[]): void {
    this.cam = cam; this.used = 0; const q = this.fx.quiet ? 0.5 : 1, loop = (row: number, every = 3): number => row * N + (Math.floor(this.t / every) % N);
    s.f.forEach((f, i) => {
      if (f.char !== 'victor') return;
      const m = f.state === 'attack' && f.move ? moveOf(f.char, f.move) : null;
      // 超載儲存中：腳邊一圈綠光
      if (f.boost) this.put({ tex: VFX.ring, frame: Math.floor(this.t / 2) % RINGS, x: f.x, y: GROUND_Y + f.y - 1, w: 92, h: 16, tint: MAIN, alpha: 0.7 * q, add: true }, this.back);
      if (!m) return;
      if (m.focus) this.put({ tex: VFX.glow, x: f.x, y: GROUND_Y + f.y - 70, w: 120 + 60 * Math.min(1, f.charge / m.focus), h: 170, tint: DEEP, alpha: (0.3 + 0.5 * Math.min(1, f.charge / m.focus)) * q, add: true }, this.back);
      if (m.motion && m.kind === 'super' && f.moveT >= m.motion.from && f.moveT <= m.motion.to) for (let k = 3; k > 0; k--) this.ghost(sprites[i], -k * 12 * f.facing, (0.42 - 0.1 * k) * q);
      if (m.id === 'victor_sp1') {
        const k = f.moveT - m.startup; if (k < 1 || k > m.active + 8) return;
        const u = Math.min(1, k / 6) * Math.min(1, (m.active + 9 - k) / 8), x = f.x + f.facing * (STORM.from + (Math.min(k, m.active) / STORM.gap) * STORM.step);
        this.put({ tex: VFX.glow, x, y: GROUND_Y + 2, w: 210, h: 24, tint: MAIN, alpha: 0.7 * u * q, add: true }, this.back);
        this.put({ tex: VFX.glow, x, y: GROUND_Y - 76, w: 190, h: 210, tint: DEEP, alpha: 0.7 * u * q, add: true }, this.back);
        this.put({ tex: SONIC_TEX, frame: loop(FX.storm, 2), x, y: GROUND_Y - 78, w: 215 * (0.6 + 0.4 * u), alpha: u, flip: f.facing === -1 });
      }
    });
    for (const k of s.shots) {
      const m = moveOf(s.f[k.owner].char, k.move), y = GROUND_Y + k.y, flip = k.dir === -1;
      if (k.kind === 'shield') {
        const b = m.shield!, left = b.life - k.age, u = Math.min(1, (k.age + 1) / 6) * (left < 24 ? 0.5 + 0.35 * Math.sin(this.t * 0.9) : 1);
        this.put({ tex: VFX.glow, x: k.x, y: GROUND_Y + 2, w: 84, h: 13, tint: MAIN, alpha: 0.5 * u * q, add: true }); this.put({ tex: VFX.glow, x: k.x, y: GROUND_Y - 62, w: 96, h: 160, tint: DEEP, alpha: (k.move.endsWith('+') ? 0.8 : 0.45) * u * q, add: true });
        this.put({ tex: SONIC_TEX, frame: loop(FX.shield), x: k.x, y: GROUND_Y - b.height / 2 - 2, w: 150, flip, alpha: u });
      } else if ((k.kind === 'sonic' || k.kind === 'cross') && k.age >= 1) {
        const big = k.kind === 'cross', r = m.pulse!.r * (k.wait ? 1.15 : 1), plus = k.move.endsWith('+');
        this.put({ tex: VFX.glow, x: k.x, y: GROUND_Y + 3, w: r * 5, h: 11, tint: MAIN, alpha: 0.4 * q, add: true }); this.put({ tex: VFX.glow, x: k.x - 6 * k.dir, y, w: r * 6, h: r * 5, tint: DEEP, alpha: (plus ? 0.85 : 0.55) * q, add: true });
        this.put({ tex: SONIC_TEX, frame: loop(big ? FX.cross : FX.orb, 2), x: k.x, y, w: r * (big ? 7.6 : 8), flip });
      }
    }
    for (const o of this.once) this.put({ tex: SONIC_TEX, frame: o.row * N + Math.min(N - 1, Math.floor((o.t * N) / o.life)), x: o.x, y: o.y, w: o.w, flip: o.dir === -1 });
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
