import Phaser from 'phaser';
import { birdCel, birdReady, birdStrike } from '../core/bird';
import type { BirdMode, FighterState, MatchState, SimEvent } from '../core/types';
import { edgeNow } from '../core/weapon';
import { AKANE_RUSH_FX as RUSH } from '../data/akane';
import { GROUND_Y } from '../data/constants';
import { moveOf } from '../data/moves';
import { FEATHER_TEX, hawkTex, type Pal } from '../services/assets';
import type { ChiView } from './chi';
import type { ScreenShake } from './shake';
import { VFX } from './vfxtex';

const DEEP = 0xe0321c, MAIN = 0xff8c6f, PALE = 0xffe6d4, TINTS = [0xffffff, 0xffdc8c, MAIN, DEEP], GOLD = [0xffffff, 0xffe08a, 0xff9a2e];
/** 特效圖集的列，順序與素材包 FX01～FX14 相同；每列九格。BOX 為一格對應的邏輯單位（圖集 json 的 fxBox） */
const FX = { slash: 0, sweep: 1, lunge: 2, rise: 3, trail: 4, feather: 5, riposte: 6, wind: 7, dive: 8, smash: 9, chorus: 10, whirl: 11, wings: 12, blaze: 13 } as const, N = 9;
const BOX = [166.5, 166.5, 166.5, 166.5, 175.2, 167.3, 166.5, 169.7, 171.3, 166.5, 166.5, 167.3, 166.5, 166.5] as const;
/** 飛鷹圖集的列與每格的邏輯單位 */
const BIRD_ROW: Readonly<Record<BirdMode, number>> = { idle: 0, fly: 1, glide: 2, dive: 3, attack: 4, return: 5, grab: 6, carry: 7, stun: 8, land: 9, perch: 10, super: 11 }, BIRD_BOX = 140;
/** 循環的特效只在成形的幾格來回，不會一閃一滅 */
const LOOP = [2, 3, 4, 5, 4, 3] as const;
/** 刀身 70% 處：刀光的定位點 */
const ANCHOR = 0.7;
const rnd = Phaser.Math.FloatBetween;
/** 素材主體不在格子中央的特效：半月向右、向下偏，俯衝的火頭在右下；以定位點為準要往回移多少格寬 */
const SHIFT: Readonly<Record<number, readonly [x: number, y: number]>> = { [FX.rise]: [-0.2, -0.2], [FX.dive]: [0, -0.34] };
/** 各招的刀光：特效列、大小、旋轉（度，面向右）、上下翻轉 */
const SLASH: Readonly<Record<string, readonly [row: number, size: number, rot?: number, flipY?: boolean]>> = {
  '5LP': [FX.lunge, 0.42, -24], '2LP': [FX.lunge, 0.42, 10], jLP: [FX.lunge, 0.42, -24], '5MP': [FX.slash, 0.8], '2MP': [FX.slash, 0.8], jMP: [FX.slash, 0.8, 12],
  '5HP': [FX.rise, 1.05, 0, true], '2HP': [FX.rise, 1.05], jHP: [FX.rise, 1, 20, true], akane_thrust: [FX.lunge, 0.85], akane_recant: [FX.slash, 0.85, 0, true], akane_fell: [FX.sweep, 0.95],
};
interface Once { row: number; x: number; y: number; w: number; dir: 1 | -1; t: number; life: number; rot: number; flipY: boolean; who?: 0 | 1; /** 出招期間跟著刀身定位點 */ blade?: number }
interface Put { tex: string; frame?: number; x: number; y: number; w: number; rot?: number; tint?: number; alpha?: number; flip?: boolean; flipY?: boolean; add?: boolean }

/** AKANE 的十四組素材特效與兩隻朱羽。特效由招式步數或事件各觸發一次，循環的只有共鳴、飛行風與反射光，狀態一結束就不再畫；不參與任何判定。 */
export class VermilionView {
  readonly back: Phaser.GameObjects.Container; readonly front: Phaser.GameObjects.Container;
  dark = 0;
  private readonly pool: Phaser.GameObjects.Image[] = []; private used = 0; private t = 0; private cam = 0; private once: Once[] = [];
  constructor(private readonly scene: Phaser.Scene, private readonly fx: ChiView, private readonly shake: ScreenShake, private readonly pals: readonly [Pal, Pal]) { this.back = scene.add.container(0, 0); this.front = scene.add.container(0, 0); }
  get count(): number { return this.once.length; }
  clear(): void { this.dark = 0; this.once = []; }
  private play(row: number, x: number, y: number, size: number, dir: 1 | -1, life = 18, o: Partial<Once> = {}): void { this.once.push({ row, x, y, w: BOX[row] * size, dir, t: 0, life, rot: 0, flipY: false, ...o }); }
  private ring(x: number, y: number, size: number, to: number, life: number, tint: number, ratio = 1): void { this.fx.parts.emit({ tex: VFX.wave, x, y, life, size, to, ratio, tint, alpha: 0.8 }); }

  react(e: SimEvent, s: MatchState): void {
    if (e.type === 'roundStart') { this.clear(); return; }
    const who = e.type === 'hit' || e.type === 'block' ? e.attacker : 'who' in e ? e.who : null;
    if (who === null || s.f[who].char !== 'akane') return;
    const f = s.f[who];
    switch (e.type) {
      case 'reflect': this.play(FX.riposte, e.x, e.y, 0.85, f.facing, 16); this.ring(e.x, e.y, 20, 120, 16, MAIN, 1.4); this.fx.sparkle(e.x, e.y, 20, 6, TINTS, 18); this.shake.hit(2.2, 7); break;
      case 'surge': {
        const y = GROUND_Y + f.y - 70; this.ring(f.x, y, e.on ? 30 : 20, e.on ? 210 : 90, 20, e.on ? DEEP : PALE); this.fx.sparkle(f.x, y, e.on ? 34 : 10, e.on ? 7 : 3.4, TINTS, 20);
        if (e.on) { this.play(FX.wings, f.x, y - 20, 1.2, f.facing, 24); this.shake.hit(4, 12); } break;
      }
      case 'bird': {
        const y = GROUND_Y + e.y;
        if (e.on === 'launch') { this.play(FX.feather, e.x, y, 0.5, f.facing, 14); this.fx.sparkle(e.x, y, 8, 3.4, TINTS, 14); }
        else if (e.on === 'grab') { this.fx.gust(f.x, 8, 3); this.play(FX.wind, f.x, GROUND_Y + f.y - 30, 0.9, f.facing, 20); }
        else if (e.on === 'stun') { this.play(FX.feather, e.x, y, 0.85, f.facing, 20); this.fx.sparkle(e.x, y, 14, 4.6, GOLD, 18); this.shake.hit(2.4, 8); }
        else if (e.on === 'drop') this.fx.sparkle(e.x, y, 8, 3, TINTS, 14);
        break;
      }
      case 'hit': {
        if (e.shot || e.area) break;
        const m = moveOf(f.char, e.move), z = m.kind === 'super';
        this.fx.sparkle(e.x, e.y, z ? 20 : m.heavy ? 20 : 9, z ? 6.5 : m.heavy ? 6 : 4, TINTS, 16);
        if (e.bird) { this.play(FX.feather, e.x, e.y, e.last ? 0.8 : 0.6, e.bird, 18); this.shake.hit(2.4, 7); break; }
        if (m.heavy || z) this.ring(e.x, e.y, 18, z && e.last ? 210 : 110, 15, PALE);
        if (z) this.shake.hit(e.last && !m.lockTo ? 7.5 : 2.4, e.last && !m.lockTo ? 18 : 6);
        break;
      }
      case 'block': if (e.bird) this.play(FX.feather, e.x, e.y, 0.4, e.bird, 12); break;
      default: break;
    }
  }

  tick(s: MatchState): void {
    this.t++; let want = 0; const live = s.hitstop === 0 && s.freeze === 0;
    if (s.hitstop === 0) { for (const o of this.once) o.t++; this.once = this.once.filter((o) => o.t < o.life && !(o.blade !== undefined && o.t < 3 && s.f[o.who!].attackId !== o.blade)); }
    s.f.forEach((f, n) => {
      if (f.char !== 'akane') return;
      const i = n as 0 | 1, foe = s.f[1 - n], m = f.state === 'attack' && f.move ? moveOf(f.char, f.move) : null, k = f.moveT, d = f.facing;
      if (m?.kind === 'super') {
        want = m.rush ? (k < RUSH.final + 6 ? 0.5 : 0) : 0.6;
        if (k <= m.startup && !m.rush) this.fx.inhale(f.x, GROUND_Y + f.y - 74, 4, 40, 130, 16, TINTS);
        if (m.rush) this.shake.focus((f.x + foe.x) / 2 - this.cam, k >= RUSH.final - 10 && k < RUSH.final + 6 ? 1.08 : 1.03);
      }
      if (!live) return;
      if (f.surge && this.t % 5 === 0) this.fx.parts.emit({ tex: VFX.streak, x: f.x + rnd(-22, 22), y: GROUND_Y + f.y - rnd(6, 60), vx: 0, vy: -rnd(0.8, 2.2), life: rnd(12, 22), size: rnd(8, 18), to: 3, ratio: 0.3, along: true, tint: TINTS[this.t % 4] });
      if (!m) return;
      const hit = k === m.startup + 1, sl = SLASH[m.id], id = m.art?.id, deg = Math.PI / 180;
      const at = (row: number, size: number, rot = 0, flipY = false, life = 16): void => this.play(row, 0, 0, size, d, life, { who: i, blade: f.attackId, rot: rot * deg, flipY });
      if (hit && sl) at(sl[0], sl[1], sl[2], sl[3], m.heavy ? 18 : 14);
      if (hit && id === 's1') at(FX.lunge, 1.05, 0, false, m.active + 8);
      if (hit && id === 's2') at(FX.rise, m.art!.ver === 'EX' || m.art!.ver === 'H' ? 1.2 : 1.05, 0, false, 18);
      if (hit && id === 's4') this.play(FX.sweep, f.x + 26 * d, GROUND_Y + f.y - 78, 0.9, d, m.active + 10, { who: i });
      if (hit && m.id.startsWith('akane_s5_b')) at(FX.dive, 0.75, 45, false, 20);
      if (k === 1 && (m.id === 'akane_s5_a_land' || m.id === 'akane_s5_b_land')) { const low = m.id === 'akane_s5_b_land'; this.play(FX.smash, f.x + (low ? 10 : 40) * d, GROUND_Y - 44, low ? 0.95 : 0.7, d, 20); this.fx.gust(f.x, low ? 12 : 8, 3.4); this.shake.hit(low ? 4.4 : 2.6, 9); }
      if (m.focus && k <= m.startup) { this.fx.inhale(f.x, GROUND_Y + f.y - 70, 1, 30, 90, 16, TINTS); if (k % 12 === 0) this.ring(f.x, GROUND_Y - 2, 30, 110, 16, DEEP, 0.2); }
      if (m.id === 'akane_sp1') {
        const q = k - m.startup;
        for (let j = 0; j < 6; j++) if (q === m.hits[j + 1].from) at([FX.slash, FX.rise, FX.lunge][j % 3], 0.95, 0, j % 2 === 1, 12);
        if (q === m.hits[7].from) { this.play(FX.whirl, f.x + 34 * d, GROUND_Y - 78, 1.35, d, 26, { who: i }); this.fx.gust(f.x, 16, 5); }
      }
      if (m.id === 'akane_sp2' && hit) at(FX.lunge, 1.1);
      if (m.rush) {
        const y = GROUND_Y + foe.y - 72;
        if (RUSH.bird.includes(k as 12)) this.play(FX.trail, foe.x, y - 14, 0.9, k === RUSH.bird[0] ? d : d === 1 ? -1 : 1, 16);
        const c = RUSH.slash.indexOf(k as 38); if (c >= 0) this.play(([FX.slash, FX.rise, FX.sweep] as const)[c % 3], foe.x - 6 * d, y, 0.95, d, 13, { flipY: c % 2 === 1 });
        if (k === RUSH.rise) this.play(FX.rise, f.x + 40 * d, GROUND_Y - 88, 1.2, d);
        if (k === RUSH.wings) this.play(FX.wings, f.x, GROUND_Y + f.y - 92, 1.6, d, 30);
        if (k === RUSH.dive) { this.play(FX.dive, f.x + 16 * d, GROUND_Y + f.y - 50, 1.3, d, 20); this.shake.hit(4, 10); }
        if (k === RUSH.final) { this.play(FX.blaze, foe.x, GROUND_Y - 62, 1.9, d, 28); this.ring(foe.x, GROUND_Y - 50, 30, 300, 24, PALE, 0.5); this.fx.sparkle(foe.x, GROUND_Y - 50, 40, 8, TINTS, 24); this.fx.gust(foe.x, 16, 5); this.shake.hit(9, 20); }
      }
    });
    this.dark += (want - this.dark) * (want > this.dark ? 0.4 : 0.06); if (this.dark < 0.01 && !want) this.dark = 0;
  }

  draw(s: MatchState, cam: number): void {
    this.cam = cam; this.used = 0; const q = this.fx.quiet ? 0.5 : 1, loop = LOOP[Math.floor(this.t / 4) % LOOP.length];
    s.f.forEach((f, i) => {
      if (f.char !== 'akane') return;
      if (f.surge) this.cell(FX.chorus, loop, f.x, GROUND_Y + f.y - 72, 1.25, f.facing, (f.surge < 90 && this.t % 16 < 8 ? 0.3 : 0.6) * q, this.back);
      const m = f.state === 'attack' && f.move ? moveOf(f.char, f.move) : null;
      if (m) {
        const e = f.moveT - m.startup;
        if (m.fly) this.cell(FX.wind, loop, f.x, GROUND_Y + f.y - 22, 0.8, f.facing, 0.75 * q, this.back);
        if (m.id.startsWith('akane_s5_a') && e >= 1 && m.leap) this.put({ tex: FEATHER_TEX, frame: FX.dive * N + loop, x: f.x + 14 * f.facing, y: GROUND_Y + f.y - 62, w: BOX[FX.dive] * 0.95, flip: f.facing === -1, rot: (Math.atan2(m.leap.vy, m.leap.vx) - Math.PI / 4) * f.facing, alpha: 0.9 * q }, this.back);
        if (m.reflect && e >= 1 && e <= m.active) this.cell(FX.riposte, loop, f.x + 44 * f.facing, GROUND_Y + f.y - 84, 0.7, f.facing, 0.85 * q);
        if (m.deflect && e >= 1 && e <= m.active && !f.segHit) this.put({ tex: VFX.glow, x: f.x + 46 * f.facing, y: GROUND_Y - 84, w: 110, tint: GOLD[1], alpha: 0.6 * q, add: true });
      }
      this.hawk(f, i as 0 | 1, loop, q);
    });
    for (const o of this.once) {
      let { x, y } = o;
      if (o.who !== undefined) {
        const f = s.f[o.who];
        if (o.blade !== undefined) { const e = f.attackId === o.blade && o.t < 7 ? edgeNow(f) : null; if (e) { o.x = (e.ax + (e.bx - e.ax) * ANCHOR - f.x) * o.dir; o.y = e.ay + (e.by - e.ay) * ANCHOR - f.y; } else if (o.t === 0 && !o.x) { o.x = 52; o.y = -82; } x = f.x + o.x * o.dir; y = GROUND_Y + f.y + o.y; }
      }
      const h = o.blade !== undefined && SHIFT[o.row]; if (h) { x += h[0] * o.w * o.dir; y += h[1] * o.w * (o.flipY ? -1 : 1); }
      this.put({ tex: FEATHER_TEX, frame: o.row * N + Math.min(N - 1, Math.floor((o.t * N) / o.life)), x, y, w: o.w, flip: o.dir === -1, flipY: o.flipY, rot: o.rot * o.dir });
    }
    for (let i = this.used; i < this.pool.length; i++) this.pool[i].setVisible(false);
  }
  /** 位置、影格與朝向都直接讀核心，和判定、手腕綁定是同一組座標。待命時在人物後面，其餘在前面 */
  private hawk(f: FighterState, i: 0 | 1, loop: number, q: number): void {
    const b = f.bird; if (!b) return;
    const y = GROUND_Y + b.y, front = !birdReady(f) && b.mode !== 'return', to = front ? this.front : this.back;
    if (b.job && b.job.t >= b.job.n1 && b.mode !== 'attack') { const p = birdStrike(f), rot = Math.atan2(b.job.y2 - b.job.y1, Math.abs(b.job.x2 - b.job.x1)) * b.dir; this.put({ tex: FEATHER_TEX, frame: FX.trail * N + loop, x: p.x - 30 * b.dir, y: GROUND_Y + p.y - 8, w: BOX[FX.trail] * 0.75, flip: b.dir === -1, rot, alpha: 0.85 * q }, to); }
    if (f.surge) this.put({ tex: VFX.glow, x: b.x, y, w: 110, tint: DEEP, alpha: 0.4 * q, add: true }, to);
    this.put({ tex: hawkTex(this.pals[i]), frame: BIRD_ROW[b.mode] * N + birdCel(b), x: b.x, y, w: BIRD_BOX, flip: b.dir === -1 }, to);
  }
  private cell(row: number, cel: number, x: number, y: number, size: number, dir: 1 | -1, alpha: number, to = this.front): void { this.put({ tex: FEATHER_TEX, frame: row * N + cel, x, y, w: BOX[row] * size, flip: dir === -1, alpha }, to); }
  private put(o: Put, to = this.front): void {
    if (!this.scene.textures.exists(o.tex)) return;
    let im = this.pool[this.used++]; if (!im) { im = this.scene.add.image(0, 0, o.tex); this.pool.push(im); }
    im.setTexture(o.tex, o.frame).setVisible(true).setBlendMode(o.add ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL); to.add(im);
    im.setFlipX(o.flip ?? false).setFlipY(o.flipY ?? false).setOrigin(0.5).setPosition(o.x - this.cam, o.y).setScale(o.w / im.frame.width).setRotation(o.rot ?? 0).setTint(o.tint ?? 0xffffff).setAlpha(o.alpha ?? 1);
  }
}
