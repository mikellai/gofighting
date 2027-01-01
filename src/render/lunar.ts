import Phaser from 'phaser';
import type { FighterState, MatchState, SimEvent } from '../core/types';
import { GROUND_Y } from '../data/constants';
import { DAWN_FX } from '../data/luna';
import { moveOf } from '../data/moves';
import { LUNAR_TEX } from '../services/assets';
import type { ChiView } from './chi';
import type { ScreenShake } from './shake';
import { RINGS, VFX } from './vfxtex';

/** LUNA 的月影配色；招名筆刷共用 */
export const LUNAR_TONE = { brush: ['#3a1470', '#9a4dff'], ink: '#170634', glow: '#dcc2ff' } as const;
const DEEP = 0x5a24b0, MAIN = 0xa45cff, PALE = 0xf2eaff, TINTS = [0xffffff, PALE, MAIN];
/** 特效圖集的列：旋踢氣旋、升龍月牙、突進殘影、俯衝氣流、命中衝擊、集中氣場、終結爆發；每列九格 */
const FX = { spin: 0, arc: 1, dash: 2, dive: 3, burst: 4, aura: 5, finale: 6 } as const, N = 9;
const rnd = Phaser.Math.FloatBetween;
interface Put { tex: string; frame?: number; x: number; y: number; w: number; h?: number; rot?: number; tint?: number; alpha?: number; flip?: boolean; add?: boolean }
/** who：跟著該角色移動，x、y 為相對位置（x 以面向為正） */
interface Once { row: number; x: number; y: number; w: number; dir: 1 | -1; t: number; life: number; rot: number; who?: 0 | 1; back: boolean }

/** LUNA 的月影演出：素材包的七組獨立特效，加上光暈與粒子。集中氣場循環播放，其餘由招式步數或命中事件各觸發一次；不參與任何判定。 */
export class LunarView {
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
      case 'boost': if (s.f[e.who].char === 'luna') { const f = s.f[e.who]; this.ring(f.x, GROUND_Y + f.y - 74, 20, e.used ? 90 : 170, 18, MAIN); this.sparks(f.x, GROUND_Y + f.y - 74, e.used ? 10 : 24, 5); } break;
      case 'hit': {
        const a = s.f[e.attacker]; if (a.char !== 'luna' || e.area) break;
        const m = moveOf(a.char, e.move); if (m.kind === 'normal') break;
        const sup = m.kind === 'super', end = sup && e.last && !m.lockTo;      // 突進的首擊不算終結
        if (end) { this.play(FX.finale, e.x, e.y - 6, 250, a.facing, 27); this.fx.gust(e.x, 12, 4); } else this.play(FX.burst, e.x, e.y, sup ? 74 : e.last ? 104 : 72, a.facing, 15);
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
    s.f.forEach((f, n) => {
      const m = f.char === 'luna' && f.state === 'attack' && f.move ? moveOf(f.char, f.move) : null; if (!m) return;
      const i = n as 0 | 1, y = GROUND_Y + f.y, k = f.moveT, big = m.art?.ver === 'EX' || m.id.endsWith('+') ? 1.18 : 1, id = m.art?.id;
      if (m.kind === 'super') {
        want = Math.max(want, m.rush && k > m.rush.free ? 0.2 : 0.62);
        if (m.rush) this.shake.focus(f.x + 24 * f.facing - this.cam, k < 28 ? 1.1 : 1.03);
        else if (k <= m.startup) this.fx.inhale(f.x, y - 74, 4, 40, 130, 16, TINTS);
      }
      if (!live) return;
      if (id === 's1' && k === m.startup - 3) this.ride(i, f, FX.spin, 26, -34, 150 * big, 20);
      if (m.id === 'luna_s5b_slide' && k === m.startup) this.ride(i, f, FX.spin, 30, -14, 140, 18);
      if (id === 's2' && k === m.startup + 1) this.ride(i, f, FX.arc, 22, -88, 165 * big, 20);
      if (id === 's3' && k === 4) this.ride(i, f, FX.dash, -46, -74, 170 * big, 15, { back: true });
      if (id === 's5' && k === m.leap!.at) this.ride(i, f, FX.dash, -46, -66, 150 * big, 16, { back: true });
      // 原圖朝右下 45 度，轉到實際俯衝角度
      if (id === 's4' && k === m.leap!.at) this.ride(i, f, FX.dive, 30, -50, 170 * big, 22, { rot: Math.atan2(m.leap!.vy, m.leap!.vx) - Math.PI / 4 });
      if (m.id === 'luna_sp1') {
        if (k === 4) this.ride(i, f, FX.dash, -46, -70, 190, 16, { back: true });
        const h = [[1, -14], [15, -76], [33, -104]].find(([b]) => k === m.startup + b); if (h) this.ride(i, f, FX.spin, 30, h[1], 160, 16);
      }
      if (m.id === 'luna_sp2_rush') { if (k === DAWN_FX.rise) this.ride(i, f, FX.arc, 26, -84, 190, 20); if (k === DAWN_FX.dive) this.ride(i, f, FX.dive, 32, -50, 200, 24); }
      if (m.focus && k <= m.startup) { this.fx.inhale(f.x, y - 70, 1, 30, 90, 16, TINTS); if (this.t % 12 === 0) this.ring(f.x, y - 2, 30, 110, 16, MAIN, 0.2); }
      if (m.lockTo || (m.rush && m.kind === 'super' && k < m.rush.free)) this.fx.parts.emit({ tex: VFX.streak, x: f.x - 20 * f.facing, y: y - rnd(20, 110), vx: -f.facing * rnd(1, 3), vy: 0, life: rnd(8, 14), size: rnd(16, 34), to: 4, ratio: 0.12, along: true, tint: TINTS[this.t % 3] });
    });
    this.dark += (want - this.dark) * (want > this.dark ? 0.4 : 0.06); if (this.dark < 0.01 && !want) this.dark = 0;
  }

  draw(s: MatchState, cam: number, sprites: readonly Phaser.GameObjects.Image[]): void {
    this.cam = cam; this.used = 0; const q = this.fx.quiet ? 0.5 : 1;
    s.f.forEach((f, i) => {
      if (f.char !== 'luna') return;
      const m = f.state === 'attack' && f.move ? moveOf(f.char, f.move) : null;
      // 集中儲存中：腳邊一圈紫光
      if (f.boost) this.put({ tex: VFX.ring, frame: Math.floor(this.t / 2) % RINGS, x: f.x, y: GROUND_Y + f.y - 1, w: 92, h: 16, tint: MAIN, alpha: 0.7 * q, add: true }, this.back);
      if (!m) return;
      if (m.focus && f.moveT <= m.startup) {
        const u = Math.min(1, f.charge / m.focus);
        this.put({ tex: VFX.glow, x: f.x, y: GROUND_Y + f.y - 70, w: 120 + 60 * u, h: 170, tint: DEEP, alpha: (0.3 + 0.5 * u) * q, add: true }, this.back);
        this.put({ tex: LUNAR_TEX, frame: FX.aura * N + (Math.floor(this.t / 3) % N), x: f.x, y: GROUND_Y + f.y - 68, w: 200, alpha: 0.6 + 0.4 * u, flip: f.facing === -1 }, this.back);
      }
      const fast = m.leap && m.art ? f.moveT >= m.leap.at && f.moveT < m.leap.at + 18 : m.motion && m.kind !== 'normal' && f.moveT >= m.motion.from && f.moveT <= m.motion.to;
      if (fast) for (let k = 3; k > 0; k--) this.ghost(sprites[i], -k * (m.kind === 'super' ? 12 : 9) * f.facing, (0.38 - 0.1 * k) * q);
    });
    for (const o of this.once) {
      const f = o.who === undefined ? null : s.f[o.who];
      this.put({ tex: LUNAR_TEX, frame: o.row * N + Math.min(N - 1, Math.floor((o.t * N) / o.life)), x: f ? f.x + o.x * o.dir : o.x, y: f ? GROUND_Y + f.y + o.y : o.y, w: o.w, flip: o.dir === -1, rot: o.rot }, o.back ? this.back : this.front);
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
