import Phaser from 'phaser';
import type { FighterState, MatchState, SimEvent } from '../core/types';
import { GROUND_Y } from '../data/constants';
import { moveOf } from '../data/moves';
import { rinField } from '../data/rin';
import { MOON_TEX } from '../services/assets';
import type { ChiView } from './chi';
import type { ScreenShake } from './shake';
import { RINGS, VFX } from './vfxtex';

/** RIN 的紫月配色；招名筆刷共用 */
export const MOON_TONE = { brush: ['#2a0a6e', '#7a2fe0'], ink: '#16043c', glow: '#c88bff' } as const;
const DEEP = 0x5a1ce0, MAIN = 0xa24dff, PALE = 0xe6c8ff, TINTS = [0xffffff, PALE, MAIN];
/** 氣功彈圖為朝右的彗星形：亮核位置（佔圖寬、高）與圖寬相對判定半徑的倍數 */
const ORB = { cx: 0.77, cy: 0.53, w: 4.6 };
const TAU = Math.PI * 2, rnd = Phaser.Math.FloatBetween;
interface Put { tex: string; frame?: number; x: number; y: number; w: number; h?: number; rot?: number; tint?: number; alpha?: number; flip?: boolean; add?: boolean; ox?: number; oy?: number }

/** RIN 的紫月演出：氣功彈、氣場、位移殘影、踩踏與蹬牆。月弧與鳳凰已畫在專屬圖裡，這裡只補飛行物與光效；不參與任何判定。 */
export class MoonView {
  /** 角色後方的殘影；前方的飛行物與氣場 */
  readonly back: Phaser.GameObjects.Container; readonly front: Phaser.GameObjects.Container;
  dark = 0;
  private readonly pool: Phaser.GameObjects.Image[] = []; private used = 0; private t = 0; private cam = 0;
  constructor(private readonly scene: Phaser.Scene, private readonly fx: ChiView, private readonly shake: ScreenShake) { this.back = scene.add.container(0, 0); this.front = scene.add.container(0, 0); }
  clear(): void { this.dark = 0; }

  // ── 事件 ──
  react(e: SimEvent, s: MatchState): void {
    switch (e.type) {
      case 'roundStart': this.clear(); break;
      case 'launch': if (e.kind === 'moon') { this.fx.sparkle(e.x, e.y, 12, 3.4, TINTS, 13); this.ring(e.x, e.y, 14, 48, 12, MAIN); } break;
      case 'hop': this.ring(e.x, e.y, 14, 74, 14, PALE, 0.4); this.fx.sparkle(e.x, e.y, 12, 4, TINTS, 14); break;
      case 'jump': if (e.wall) { this.ring(e.wall.x + 4 * e.wall.dir, e.wall.y, 12, 44, 16, PALE, 2); this.fx.sparkle(e.wall.x + 6 * e.wall.dir, e.wall.y, 10, 3.6, TINTS, 14); } break;
      case 'hit': case 'block': {
        const a = s.f[e.attacker]; if (a.char !== 'rin' || e.area) break;
        const m = moveOf(a.char, e.move); if (m.kind === 'normal') break;
        if (e.type === 'block') { this.ring(e.x, e.y, 16, 56, 12, PALE); this.fx.sparkle(e.x, e.y, 7, 3.2, TINTS, 13); break; }
        const sup = m.kind === 'super', big = e.last && (sup || m.art?.ver === 'EX');
        this.ring(e.x, e.y, 16, big ? 220 : e.last ? 110 : 60, big ? 22 : 12, MAIN); this.fx.sparkle(e.x, e.y, big ? 36 : e.last ? 16 : 6, big ? 7.6 : 4.2, TINTS, big ? 24 : 14);
        if (sup) this.shake.hit(e.last ? 7 : 2, e.last ? 18 : 5);
        if (big) this.fx.gust(e.x, 12, 4);
        break;
      }
      default: break;
    }
  }
  private ring(x: number, y: number, size: number, to: number, life: number, tint: number, ratio = 1): void { this.fx.parts.emit({ tex: VFX.wave, x, y, life, size, to, ratio, tint, alpha: 0.8 }); }

  // ── 每步 ──
  /** 氣功陣目前作用中的段數；沒有時為 −1 */
  private field(f: FighterState): number { const m = f.state === 'attack' && f.move === 'rin_sp1' ? moveOf(f.char, f.move) : null, a = m ? f.moveT - m.startup : 0; return m && a > 0 && a <= m.active ? m.hits.findIndex((h) => a >= h.from && a <= h.to) : -1; }
  tick(s: MatchState): void {
    this.t++; let want = 0; const live = s.hitstop === 0;
    for (const f of s.f) {
      const m = f.char === 'rin' && f.state === 'attack' && f.move ? moveOf(f.char, f.move) : null; if (!m) continue;
      const y = GROUND_Y + f.y;
      if (m.kind === 'super') {
        want = Math.max(want, m.rush && f.moveT > m.rush.free ? 0.2 : 0.66);
        if (m.rush) this.shake.focus(f.x + 24 * f.facing - this.cam, f.moveT < 64 ? 1.1 : 1.03);
        else if (f.moveT <= m.startup) this.fx.inhale(f.x + (m.lockTo ? 0 : 20) * f.facing, y - 84, 4, 40, 130, 16, TINTS);
        const i = this.field(f); if (i >= 0) { const q = rinField(i); this.shake.hit(1.4, 3); if (live) this.fx.inhale(f.x + q.x * f.facing, y + q.y, 3, q.r, q.r + 40, 12, TINTS); }
      } else if (live && m.dash && this.t % 3 === 0) this.fx.gust(f.x - 14 * f.facing, 2, 1.6);
      if (live && f.y < 0 && (m.lift || m.rush) && this.t % 2 === 0) this.fx.parts.emit({ tex: VFX.streak, x: f.x + rnd(-14, 26) * f.facing, y: y - rnd(10, 110), vy: rnd(2, 5), life: 10, size: rnd(20, 44), ratio: 0.08, along: true, tint: this.t % 4 ? PALE : MAIN });
    }
    if (live && s.freeze === 0) for (const q of s.shots) if (q.kind === 'moon') this.fx.parts.emit({ tex: VFX.streak, x: q.x - q.dir * rnd(8, 22), y: GROUND_Y + q.y + rnd(-10, 10), vx: q.dir * rnd(0.4, 2), vy: rnd(-0.4, 0.4), life: rnd(9, 16), size: rnd(10, 24), to: 4, ratio: 0.13, along: true, tint: TINTS[this.t % 3] });
    this.dark += (want - this.dark) * (want > this.dark ? 0.4 : 0.06); if (this.dark < 0.01 && !want) this.dark = 0;
  }

  // ── 畫面 ──
  draw(s: MatchState, cam: number, sprites: readonly Phaser.GameObjects.Image[]): void {
    this.cam = cam; this.used = 0; const q = this.fx.quiet ? 0.5 : 1;
    s.f.forEach((f, i) => {
      if (f.char !== 'rin') return;
      const m = f.state === 'attack' && f.move ? moveOf(f.char, f.move) : null;
      // 位移中的殘影：沿來向淡出
      if (m?.motion && (m.dash || m.front || m.lockTo) && f.moveT >= m.motion.from && f.moveT <= m.motion.to) for (let k = 3; k > 0; k--) this.ghost(sprites[i], -k * 9 * f.facing, (0.4 - 0.1 * k) * q);
      const n = this.field(f); if (n < 0) return;
      const c = rinField(n), x = f.x + c.x * f.facing, y = GROUND_Y + f.y + c.y, r = c.r * (1 + 0.04 * Math.sin(this.t * 0.8));
      this.put({ tex: VFX.glow, x, y, w: r * 3, tint: DEEP, alpha: 0.6 * q, add: true });
      this.put({ tex: VFX.glow, x, y, w: r * 2.1, tint: MAIN, alpha: 0.75 * q, add: true }); this.put({ tex: VFX.glow, x, y, w: r * 0.9, tint: PALE, alpha: 0.8 * q, add: true });
      for (let k = 0; k < 2; k++) this.put({ tex: VFX.wave, x, y, w: r * (2.1 - k * 0.5), rot: this.t * 0.1, tint: k ? PALE : MAIN, alpha: 0.9 * q, add: true });
      for (let k = 0; k < 3; k++) this.put({ tex: VFX.ring, frame: (Math.floor(this.t / 1.5) + k * 4) % RINGS, x, y, w: r * (2.3 + k * 0.2), h: r * (0.7 + k * 0.25), rot: this.t * 0.04 + (k * TAU) / 6, tint: k % 2 ? PALE : MAIN, alpha: 0.7 * q, add: true });
      this.put({ tex: VFX.glow, x, y: GROUND_Y + 3, w: r * 3.4, h: 20, tint: MAIN, alpha: 0.5 * q, add: true });
    });
    for (const k of s.shots) {
      if (k.kind !== 'moon' || k.age < 1) continue;
      const m = moveOf(s.f[k.owner].char, k.move), x = k.x, y = GROUND_Y + k.y, r = m.pulse!.r * 1.25 * (k.wait ? 1.2 : 1) * (1 + 0.05 * Math.sin(this.t * 0.7));
      this.put({ tex: VFX.glow, x, y: GROUND_Y + 3, w: r * 5, h: 11, tint: MAIN, alpha: 0.4 * q, add: true });
      this.put({ tex: VFX.glow, x: x - 6 * k.dir, y, w: r * 5.4, h: r * 4, tint: DEEP, alpha: 0.7 * q, add: true });
      this.put({ tex: MOON_TEX, x, y, w: r * ORB.w, flip: k.dir === -1, ox: k.dir === 1 ? ORB.cx : 1 - ORB.cx, oy: ORB.cy });
      for (let i = 0; i < (m.hits.length - (k.seg ?? 0) > 1 ? 2 : 1); i++) this.put({ tex: VFX.ring, frame: (Math.floor(this.t / 1.5) + i * 5) % RINGS, x, y, w: r * 3, h: r * 1.2, rot: k.dir * (this.t * 0.06 + i * 1.5), tint: PALE, alpha: 0.8 * q, add: true });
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
  private put(o: Put): void {
    if (!this.scene.textures.exists(o.tex)) return;
    const im = this.image(o.tex, o.frame, o.add ?? false, this.front), f = im.frame;
    im.setFlipX(o.flip ?? false).setOrigin(o.ox ?? 0.5, o.oy ?? 0.5).setPosition(o.x - this.cam, o.y).setScale(o.w / f.width, (o.h ?? (o.w * f.height) / f.width) / f.height).setRotation(o.rot ?? 0).setTint(o.tint ?? 0xffffff).setAlpha(o.alpha ?? 1);
  }
}
