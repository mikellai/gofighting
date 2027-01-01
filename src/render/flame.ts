import Phaser from 'phaser';
import type { FighterState, MatchState, MoveDef, SimEvent } from '../core/types';
import { GROUND_Y } from '../data/constants';
import { moveOf } from '../data/moves';
import { FLAME_TEX } from '../services/assets';
import type { ChiView } from './chi';
import type { ScreenShake } from './shake';
import { RINGS, VFX } from './vfxtex';

/** REX 的烈焰配色；招名筆刷共用 */
export const FLAME_TONE = { brush: ['#8a1206', '#f0641a'], ink: '#3a0802', glow: '#ffb040' } as const;
const DEEP = 0xd42a08, MAIN = 0xff7a1e, PALE = 0xffe2a0, TINTS = [0xffffff, PALE, MAIN];
/** 火球圖為朝右的彗星形：亮核位置（佔圖寬、高）與圖寬相對判定半徑的倍數 */
const ORB = { cx: 0.74, cy: 0.42, w: 5 };
const rnd = Phaser.Math.FloatBetween;
interface Put { tex: string; frame?: number; x: number; y: number; w: number; h?: number; rot?: number; tint?: number; alpha?: number; flip?: boolean; add?: boolean; ox?: number; oy?: number }

/** REX 的烈焰演出：火球、疾走殘影與地面火線、昇擊火柱、落地與砸地火浪。拳腳上的火焰已畫在專屬圖裡，這裡只補飛行物與光效；不參與任何判定。 */
export class FlameView {
  /** 角色後方的殘影與火柱；前方的飛行物 */
  readonly back: Phaser.GameObjects.Container; readonly front: Phaser.GameObjects.Container;
  dark = 0;
  private readonly pool: Phaser.GameObjects.Image[] = []; private used = 0; private t = 0; private cam = 0;
  constructor(private readonly scene: Phaser.Scene, private readonly fx: ChiView, private readonly shake: ScreenShake) { this.back = scene.add.container(0, 0); this.front = scene.add.container(0, 0); }
  clear(): void { this.dark = 0; }

  // ── 事件 ──
  react(e: SimEvent, s: MatchState): void {
    switch (e.type) {
      case 'roundStart': this.clear(); break;
      case 'launch': if (e.kind === 'flame') { this.embers(e.x, e.y, 12, 3.4); this.ring(e.x, e.y, 14, 50, 12, MAIN); } break;
      case 'clash': if (s.f.some((f) => f.char === 'rex')) this.embers(e.x, e.y, 14, 5); break;
      case 'bounce': if (e.floor) { this.ring(e.x, e.y, 24, 170, 20, MAIN, 0.16); this.embers(e.x, e.y - 4, 20, 5); this.fx.gust(e.x, 12, 3.6); this.shake.hit(4.4, 12); } break;
      case 'hit': case 'block': {
        const a = s.f[e.attacker]; if (a.char !== 'rex' || e.area) break;
        const m = moveOf(a.char, e.move); if (m.kind === 'normal') break;
        if (e.type === 'block') { this.ring(e.x, e.y, 16, 56, 12, PALE); this.embers(e.x, e.y, 7, 3.2); break; }
        const sup = m.kind === 'super', big = e.last && (sup || m.art?.ver === 'EX');
        this.ring(e.x, e.y, 16, big ? 220 : e.last ? 110 : 60, big ? 22 : 12, MAIN); this.embers(e.x, e.y, big ? 36 : e.last ? 16 : 6, big ? 7.6 : 4.2);
        if (sup) this.shake.hit(e.last ? 7.5 : 2, e.last ? 18 : 5);
        if (big) this.fx.gust(e.x, 12, 4);
        break;
      }
      default: break;
    }
  }
  private ring(x: number, y: number, size: number, to: number, life: number, tint: number, ratio = 1): void { this.fx.parts.emit({ tex: VFX.wave, x, y, life, size, to, ratio, tint, alpha: 0.8 }); }
  private embers(x: number, y: number, n: number, v: number): void { this.fx.sparkle(x, y, n, v, TINTS, 15); }
  /** 往上飄的火星 */
  private rise(x: number, y: number, w: number, tint = TINTS[this.t % 3]): void { this.fx.parts.emit({ tex: VFX.streak, x: x + rnd(-w, w), y, vx: rnd(-0.4, 0.4), vy: -rnd(1.6, 4), life: rnd(10, 18), size: rnd(12, 30), to: 4, ratio: 0.16, along: true, tint }); }

  // ── 每步 ──
  /** 昇擊火柱的強度；沒有時為 0 */
  private pillar(f: FighterState, m: MoveDef | null): number {
    if (!m?.fire || f.y >= 0 || m.rush) return 0;
    const a = f.moveT - m.startup; return a > 0 && a <= m.active + 6 ? (m.fire === 2 ? 1.2 : 1) * Math.min(1, (m.active + 7 - a) / 6) : 0;
  }
  tick(s: MatchState): void {
    this.t++; let want = 0; const live = s.hitstop === 0;
    for (const f of s.f) {
      const m = f.char === 'rex' && f.state === 'attack' && f.move ? moveOf(f.char, f.move) : null; if (!m) continue;
      const y = GROUND_Y + f.y;
      if (m.kind === 'super') {
        want = Math.max(want, m.rush && f.moveT > m.rush.free ? 0.2 : 0.62);
        if (m.rush) this.shake.focus(f.x + 24 * f.facing - this.cam, f.moveT < 48 ? 1.1 : 1.03);
        else if (f.moveT <= m.startup) this.fx.inhale(f.x, y - 70, 4, 40, 130, 16, TINTS);
      }
      if (!live) continue;
      if (m.run || m.lockTo) { this.rise(f.x - 20 * f.facing, GROUND_Y + 2, 16); if (this.t % 3 === 0) this.fx.gust(f.x - 14 * f.facing, 2, 1.6); }
      if (this.pillar(f, m)) for (let i = 0; i < 2; i++) this.rise(f.x + 10 * f.facing, y - rnd(0, 90), 22);
      else if ((m.kind !== 'normal' && f.y < 0) || m.kind === 'super') this.rise(f.x + 12 * f.facing, y - rnd(20, 100), 26);
    }
    if (live && s.freeze === 0) for (const q of s.shots) if (q.kind === 'flame') this.fx.parts.emit({ tex: VFX.streak, x: q.x - q.dir * rnd(8, 24), y: GROUND_Y + q.y + rnd(-10, 10), vx: q.dir * rnd(0.4, 2), vy: -rnd(0.1, 1), life: rnd(9, 16), size: rnd(10, 24), to: 4, ratio: 0.16, along: true, tint: TINTS[this.t % 3] });
    this.dark += (want - this.dark) * (want > this.dark ? 0.4 : 0.06); if (this.dark < 0.01 && !want) this.dark = 0;
  }

  // ── 畫面 ──
  draw(s: MatchState, cam: number, sprites: readonly Phaser.GameObjects.Image[]): void {
    this.cam = cam; this.used = 0; const q = this.fx.quiet ? 0.5 : 1;
    s.f.forEach((f, i) => {
      if (f.char !== 'rex') return;
      const m = f.state === 'attack' && f.move ? moveOf(f.char, f.move) : null; if (!m) return;
      if (m.motion && (m.run || m.lockTo) && f.moveT >= m.motion.from && f.moveT <= m.motion.to) {
        for (let k = 3; k > 0; k--) this.ghost(sprites[i], -k * 11 * f.facing, (0.42 - 0.1 * k) * q);
        this.put({ tex: VFX.glow, x: f.x - 24 * f.facing, y: GROUND_Y + 2, w: 130, h: 18, tint: MAIN, alpha: 0.7 * q, add: true }, this.back);
      }
      const p = this.pillar(f, m); if (!p) return;
      const x = f.x + 10 * f.facing, h = 110 - f.y * 0.9, y = GROUND_Y - h / 2, w = 1 + 0.08 * Math.sin(this.t * 0.9);
      this.put({ tex: VFX.glow, x, y, w: 120 * p * w, h: h * 1.35, tint: DEEP, alpha: 0.75 * q * p, add: true }, this.back); this.put({ tex: VFX.glow, x, y, w: 64 * p * w, h: h * 1.25, tint: MAIN, alpha: 0.8 * q * p, add: true }, this.back);
      for (let k = 0; k < 3; k++) this.put({ tex: VFX.ring, frame: (Math.floor(this.t / 1.5) + k * 4) % RINGS, x, y: GROUND_Y - h * (0.15 + k * 0.28), w: (96 - k * 16) * p, h: 24, tint: k % 2 ? PALE : MAIN, alpha: 0.8 * q * p, add: true }, this.back);
      this.put({ tex: VFX.glow, x, y: GROUND_Y + 3, w: 150 * p, h: 20, tint: MAIN, alpha: 0.6 * q * p, add: true }, this.back);
    });
    for (const k of s.shots) {
      if (k.kind !== 'flame' || k.age < 1) continue;
      const m = moveOf(s.f[k.owner].char, k.move), x = k.x, y = GROUND_Y + k.y, r = m.pulse!.r * 1.25 * (k.wait ? 1.2 : 1) * (1 + 0.05 * Math.sin(this.t * 0.7));
      this.put({ tex: VFX.glow, x, y: GROUND_Y + 3, w: r * 5, h: 11, tint: MAIN, alpha: 0.45 * q, add: true });
      this.put({ tex: VFX.glow, x: x - 6 * k.dir, y, w: r * 5.4, h: r * 4, tint: DEEP, alpha: 0.7 * q, add: true });
      this.put({ tex: FLAME_TEX, x, y, w: r * ORB.w, flip: k.dir === -1, ox: k.dir === 1 ? ORB.cx : 1 - ORB.cx, oy: ORB.cy });
      if (m.hits.length - (k.seg ?? 0) > 1) this.put({ tex: VFX.ring, frame: Math.floor(this.t / 1.5) % RINGS, x, y, w: r * 3, h: r * 1.2, rot: k.dir * this.t * 0.06, tint: PALE, alpha: 0.8 * q, add: true });
    }
    for (let i = this.used; i < this.pool.length; i++) this.pool[i].setVisible(false);
  }
  private image(tex: string, frame: string | number | undefined, add: boolean, to: Phaser.GameObjects.Container): Phaser.GameObjects.Image {
    let im = this.pool[this.used++]; if (!im) { im = this.scene.add.image(0, 0, tex); this.pool.push(im); }
    im.setTexture(tex, frame).setVisible(true).setBlendMode(add ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL); to.add(im); return im;
  }
  private ghost(sp: Phaser.GameObjects.Image, dx: number, alpha: number): void {
    this.image(sp.texture.key, sp.frame.name, false, this.back).setFlipX(sp.flipX).setOrigin(sp.originX, sp.originY).setRotation(0).setScale(sp.scaleX, sp.scaleY).setPosition(sp.x + dx, sp.y).setTintFill(0xff7a1e).setAlpha(alpha);
  }
  private put(o: Put, to = this.front): void {
    if (!this.scene.textures.exists(o.tex)) return;
    const im = this.image(o.tex, o.frame, o.add ?? false, to), f = im.frame;
    im.setFlipX(o.flip ?? false).setOrigin(o.ox ?? 0.5, o.oy ?? 0.5).setPosition(o.x - this.cam, o.y).setScale(o.w / f.width, (o.h ?? (o.w * f.height) / f.width) / f.height).setRotation(o.rot ?? 0).setTint(o.tint ?? 0xffffff).setAlpha(o.alpha ?? 1);
  }
}
