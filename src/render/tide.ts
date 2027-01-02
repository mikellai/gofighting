import Phaser from 'phaser';
import type { CharId, Projectile, FighterState, MatchState, MoveDef, SimEvent, TideId } from '../core/types';
import { GROUND_Y } from '../data/constants';
import { moveOf } from '../data/moves';
import { isTide } from '../data/tide';
import { tideFx } from '../services/tide';
import type { ChiView } from './chi';
import type { ScreenShake } from './shake';
import { VFX } from './vfxtex';

/** 這裡負責的四鍵兵器角色；NAGI 由 torrent.ts、AKANE 由 vermilion.ts、GANZO 由 forge.ts 繪製 */
const mine = (c: CharId): c is Exclude<TideId, 'nagi' | 'akane' | 'ganzo'> => isTide(c) && c !== 'nagi' && c !== 'akane' && c !== 'ganzo';
const TAU = Math.PI * 2, rnd = Phaser.Math.FloatBetween;
/** 主色、深色、亮色、招名筆刷用色 */
export const TIDE_TONE: Record<TideId, { main: number; deep: number; pale: number; brush: readonly [string, string]; ink: string; glow: string }> = {
  nagi: { main: 0x80d8ce, deep: 0x1f7f8c, pale: 0xe8fffb, brush: ['#0b3f4a', '#2a8d92'], ink: '#03232a', glow: '#80d8ce' },
  akane: { main: 0xff8c6f, deep: 0xe0321c, pale: 0xffe6d4, brush: ['#7c1408', '#d8452a'], ink: '#3d0702', glow: '#ff9f7a' },
  ganzo: { main: 0xffa34f, deep: 0xe85a10, pale: 0xfff0cc, brush: ['#6b2a02', '#c96512'], ink: '#331300', glow: '#ffb35c' },
  sumire: { main: 0xd49cff, deep: 0x7a35c8, pale: 0xf6e8ff, brush: ['#371064', '#8240b8'], ink: '#1c0538', glow: '#d49cff' },
  hayate: { main: 0xcbeb63, deep: 0x5f8c14, pale: 0xf8ffd8, brush: ['#293f06', '#64880f'], ink: '#131f01', glow: '#cbeb63' },
  nera: { main: 0x80b8ff, deep: 0x2456d8, pale: 0xe6f1ff, brush: ['#0d2a70', '#2f66c8'], ink: '#051438', glow: '#80b8ff' },
};
/** 牽錨：右手握鐮處，相對腳底、面向右；鎖鏈由此射出 */
const HAND = { x: 60, y: -97 } as const;
/** 收回時手已縮回胸前 */
const HAND_BACK = 24;
interface Swing { id: TideId; f: FighterState; attack: number; x: number; y: number; size: number; rot: number; t: number; life: number; flip: boolean }
interface Put { tex: string; x: number; y: number; w: number; h?: number; rot?: number; alpha?: number; tint?: number; flip?: boolean; add?: boolean; ox?: number; crop?: number }

/** 三位四鍵兵器角色的刀光、飛扇、震波、鎖鏈、反射與招架。主體都是素材包的特效原圖；判定只在核心，這裡不造成傷害。 */
export class TideView {
  readonly layer: Phaser.GameObjects.Container;
  dark = 0;
  private readonly pool: Phaser.GameObjects.Image[] = []; private used = 0;
  private swings: Swing[] = []; private t = 0; private cam = 0; private pull: { who: 0 | 1; t: number } | null = null;
  constructor(private readonly scene: Phaser.Scene, private readonly fx: ChiView, private readonly shake: ScreenShake) { this.layer = scene.add.container(0, 0); }
  get count(): number { return this.swings.length; }
  clear(): void { this.swings = []; this.dark = 0; this.pull = null; }
  /** 超必殺定格與起手期間顯示招名 */
  naming(s: MatchState): number { return s.f.findIndex((f) => mine(f.char) && f.state === 'attack' && !!f.move && moveOf(f.char, f.move).kind === 'super' && f.moveT < 9); }

  // ── 事件 ──
  react(e: SimEvent, s: MatchState): void {
    if (e.type === 'roundStart') { this.clear(); return; }
    if (e.type === 'launch' && (e.kind === 'fan' || e.kind === 'quake')) {
      const T = TIDE_TONE[e.kind === 'fan' ? 'sumire' : 'ganzo'];
      if (e.kind === 'fan') { this.ring(e.x, e.y, 12, 14, 64, 1.4, T.main); this.fx.sparkle(e.x, e.y, 10, 3.2, [T.pale, T.main], 14); }
      else { this.dust(e.x - 10 * e.dir, 120, 24); this.ring(e.x, GROUND_Y + 2, 16, 30, 130, 0.14, T.main); this.fx.gust(e.x, 12, 3.6); this.shake.hit(4, 10); }
      return;
    }
    if (e.type === 'reflect') {
      if (!mine(s.f[e.who].char)) return;
      const T = TIDE_TONE.sumire; this.burst('guard', e.x, e.y, 60, 118, 16); this.ring(e.x, e.y, 16, 24, 130, 1.5, T.main); this.fx.sparkle(e.x, e.y, 24, 6, [T.pale, T.main, 0xffffff], 18); this.shake.hit(2.4, 8); return;
    }
    if (e.type === 'parry') {
      if (e.blade) return;
      const T = TIDE_TONE.nera; this.burst('guard', e.x, e.y, 66, 128, 18); this.ring(e.x, e.y, 14, 20, 150, 1, T.pale); this.fx.sparkle(e.x, e.y, 30, 7, [0xffffff, 0xffdc8c, T.main], 20); this.shake.hit(3.4, 9); return;
    }
    if (e.type === 'crush') {
      const T = TIDE_TONE.ganzo; this.burst('guard', e.x, e.y, 90, 190, 14, T.main); this.ring(e.x, e.y, 18, 30, 210, 1, T.pale); this.ring(e.x, GROUND_Y + 2, 20, 40, 240, 0.14, T.main); this.fx.sparkle(e.x, e.y, 40, 8, [T.pale, T.main, 0xffffff], 24); this.fx.gust(e.x, 14, 4.4); this.shake.hit(7, 16); return;
    }
    if (e.type === 'charged') {
      const f = s.f[e.who], T = isTide(f.char) ? TIDE_TONE[f.char] : TIDE_TONE.nagi, y = GROUND_Y - 70; this.ring(f.x, y, 14, 110, 30, 1, T.pale); this.fx.sparkle(f.x, y, 16, 4.6, [T.pale, T.main], 16); return;
    }
    if (e.type !== 'hit' && e.type !== 'block') return;
    const c = s.f[e.attacker].char, k = e.shot?.kind;
    if (k ? k !== 'fan' && k !== 'quake' : e.area || !mine(c)) return;
    const id: TideId = k === 'fan' ? 'sumire' : k === 'quake' ? 'ganzo' : c as TideId, T = TIDE_TONE[id];
    if (e.type === 'block') { this.burst('guard', e.x, e.y, 46, 88, 11); this.fx.sparkle(e.x, e.y, 9, 3.6, [0xffffff, 0xffdc8c], 13); return; }
    const m = moveOf(c, e.move), big = m.kind === 'super' && (e.last || e.ko), heavy = e.heavy || m.kind !== 'normal', dir = s.f[e.attacker].facing;
    this.burst('hit', e.x, e.y, heavy ? 72 : 46, big ? 220 : heavy ? 124 : 72, big ? 20 : heavy ? 14 : 10);
    this.fx.sparkle(e.x, e.y, big ? 50 : heavy ? 22 : 9, big ? 9 : heavy ? 6 : 3.6, [T.pale, T.main, T.deep], big ? 26 : 17);
    if (heavy) {
      this.ring(e.x, e.y, 14, 18, 110, 1, T.pale); this.shake.hit(id === 'ganzo' ? 5.4 : 3, id === 'ganzo' ? 13 : 9);
      // 沿刀路噴出的長火花
      for (let i = 0; i < this.fx.n(8); i++) this.fx.parts.emit({ tex: VFX.streak, x: e.x, y: e.y + rnd(-14, 14), vx: dir * rnd(3, 9), vy: rnd(-2.4, 2.4), drag: 0.88, life: rnd(10, 18), size: rnd(36, 78), to: 12, ratio: 0.08, along: true, tint: i % 2 ? T.pale : T.main });
    }
    if (big) { this.ring(e.x, e.y, 26, 30, 320, 1, T.main); this.ring(e.x, GROUND_Y + 2, 28, 50, 380, 0.13, T.main); this.dust(e.x, 190, 26); this.fx.gust(e.x, 18, 5.4); this.shake.hit(id === 'ganzo' ? 10 : 7.5, 18); }
    if (m.pull && m.kind === 'special') this.pull = { who: e.attacker, t: 0 };
  }
  private ring(x: number, y: number, life: number, size: number, to: number, ratio: number, tint: number): void { this.fx.parts.emit({ tex: VFX.wave, x, y, life, size, to, ratio, tint, alpha: this.fx.quiet ? 0.4 : 0.85 }); }
  private burst(n: 'hit' | 'guard', x: number, y: number, size: number, to: number, life: number, tint = 0xffffff): void { this.fx.parts.emit({ tex: tideFx(n), x, y, life, size, to, tint, rot: n === 'hit' ? rnd(0, TAU) : 0, smoke: true }); }
  private dust(x: number, to: number, life: number): void { this.fx.parts.emit({ tex: tideFx('dust'), x, y: GROUND_Y - 14, life, size: to * 0.5, to, smoke: true }); }

  // ── 每步 ──
  tick(s: MatchState): void {
    const frozen = s.hitstop > 0 || s.freeze > 0; let want = 0;
    for (const f of s.f) {
      if (!mine(f.char) || f.state !== 'attack' || !f.move) continue;
      const m = moveOf(f.char, f.move), T = TIDE_TONE[f.char], charging = !!m.hold && f.moveT === m.hold.at + 1 && f.charge > 0;
      if (m.kind === 'super' && f.moveT <= m.startup) { want = 0.62; if (s.hitstop === 0) this.fx.inhale(f.x, GROUND_Y + f.y - 76, 4, 46, 150, 15, [T.pale, T.main, T.deep]); }
      if (charging && s.hitstop === 0) { const k = f.charge / m.hold!.max; this.fx.inhale(f.x + 16 * f.facing, GROUND_Y - 78, 1 + Math.round(k * 2), 24, 60 + 40 * k, 10, [T.pale, T.main]); if (f.charge % 8 === 0) this.fx.gust(f.x, 4, 1.4 + k * 1.6); }
      if (!frozen && !charging) this.launch(f, m);
    }
    this.dark += (want - this.dark) * (want > this.dark ? 0.35 : 0.06); if (this.dark < 0.01 && !want) this.dark = 0;
    if (frozen) return;
    this.t++; if (this.pull && ++this.pull.t > 14) this.pull = null;
    for (const w of this.swings) w.t++;
    this.swings = this.swings.filter((w) => w.t < w.life && !(w.t < 3 && w.f.state !== 'attack'));
    for (const q of s.shots) {
      if (q.kind === 'fan') { if (q.age % 2 === 0) this.petal(q); }
      else if (q.kind === 'quake' && q.age % 3 === 0) { this.dust(q.x - q.dir * 12, 74, 18); this.chip(q); }
    }
  }
  private petal(q: Projectile): void { const T = TIDE_TONE.sumire; this.fx.parts.emit({ tex: VFX.streak, x: q.x - q.dir * rnd(4, 20), y: GROUND_Y + q.y + rnd(-14, 14), vx: -q.dir * rnd(0.2, 1), vy: rnd(-0.4, 0.6), ay: 0.03, life: rnd(14, 24), size: rnd(8, 16), to: 3, ratio: 0.4, rot: rnd(0, TAU), spin: 0.1, tint: rnd(0, 1) < 0.5 ? T.pale : T.main }); }
  private chip(q: Projectile): void { for (let i = 0; i < this.fx.n(3); i++) this.fx.parts.emit({ tex: VFX.puff, x: q.x + rnd(-10, 10), y: GROUND_Y - 3, vx: q.dir * rnd(0.2, 1.8), vy: -rnd(1.6, 3.8), ay: 0.22, life: rnd(16, 26), size: rnd(4, 8), to: 3, ratio: 1, tint: i % 2 ? 0x8a6a58 : 0xffb060, smoke: true }); }
  /** 每段打出的那一步放一道刀光；位置與大小依素材包 motion.mjs 的換算 */
  private launch(f: FighterState, m: MoveDef): void {
    const id = f.char as TideId, seg = m.hits.findIndex((h) => m.startup + h.from === f.moveT);
    if (seg < 0 || m.projectile || m.parry || m.reflect || !m.box) return;
    const z = m.kind === 'super', light = m.kind === 'normal' && !/H.$/.test(m.id), air = m.stance === 'air', rising = !!m.lift && !z || m.id === '2HP';
    const [bx, by, bw, bh] = m.hits[seg].box ?? m.box, low = by > -60;
    let size = z ? 186 : light ? 74 : 112, rot = id === 'nera' ? 0.1 : -0.5, x = (bx + bw) * (z ? 0.56 : 0.6), y = by + bh / 2;
    if (id === 'ganzo') { rot = 0; if (z || (!light && !rising && !air && m.kind === 'normal')) { y = -size * 0.36; x = bx + bw * 0.72; } }
    if (rising) { rot = -0.8; y = -118; }
    if (low && id !== 'ganzo') { y = -30; rot *= 0.3; }
    if (z) rot += (seg % 2 ? 0.7 : 0) - (seg === m.hits.length - 1 ? 0.15 : 0);
    if (id === 'hayate' && m.pull && !z) return;      // 牽錨畫的是鎖鏈
    this.swings.push({ id, f, attack: f.attackId, x, y, size, rot, t: 0, life: z ? 17 : light ? 9 : 12, flip: f.facing === -1 });
    const at = f.x + x * f.facing, T = TIDE_TONE[id];
    if (z) { this.ring(at, GROUND_Y + y, 18, 50, 230, 0.8, seg % 2 ? T.main : T.pale); this.fx.sparkle(at, GROUND_Y + y, 22, 6.5, [T.pale, T.main, T.deep], 20); this.shake.hit(2.6, 7); }
    // 重鎚砸地：不論有沒有打中都揚塵
    if (id === 'ganzo' && (z || m.id === '5HP')) { this.dust(f.x + (bx + bw * 0.8) * f.facing, z ? 230 : 130, z ? 30 : 20); this.ring(f.x + (bx + bw * 0.8) * f.facing, GROUND_Y + 2, 18, 30, z ? 300 : 150, 0.14, T.main); this.fx.gust(at, z ? 18 : 9, z ? 5 : 3); this.shake.hit(z ? 8 : 3.4, z ? 16 : 8); }
  }

  // ── 畫面 ──
  draw(s: MatchState, cam: number): void {
    this.cam = cam; this.used = 0;
    for (const w of this.swings) {
      const q = w.t / w.life, dir = w.flip ? -1 : 1, k = 0.8 + 0.31 * Math.sin(q * Math.PI);
      this.put({ tex: tideFx(w.id), x: w.f.x + w.x * dir, y: GROUND_Y + w.f.y + w.y, w: w.size * k, rot: (w.rot + (w.id === 'ganzo' ? 0 : q * 0.9)) * dir, alpha: Math.min(1, 2 - 2 * q), flip: w.flip });
    }
    for (const q of s.shots) this.shot(q);
    s.f.forEach((f, i) => { this.stance(f); this.chain(f, s.f[1 - i], i as 0 | 1); });
    for (let i = this.used; i < this.pool.length; i++) this.pool[i].setVisible(false);
  }
  private shot(q: Projectile): void {
    const x = q.x, y = GROUND_Y + q.y, flip = q.dir === -1;
    if (q.kind === 'fan') {
      const T = TIDE_TONE.sumire;
      this.put({ tex: VFX.glow, x, y, w: 84, tint: T.deep, alpha: this.fx.quiet ? 0.35 : 0.7, add: true });
      if (!this.fx.quiet) for (const i of [2, 1]) this.put({ tex: tideFx('sumire'), x: x - q.dir * Math.min(q.travel, i * 11), y, w: 50, rot: (q.age - i * 1.4) * 0.29 * q.dir, alpha: 0.42 - i * 0.12, flip });
      this.put({ tex: tideFx('sumire'), x, y, w: 56, rot: q.age * 0.29 * q.dir, flip });
    } else if (q.kind === 'quake') {
      const T = TIDE_TONE.ganzo;
      this.put({ tex: VFX.glow, x, y: GROUND_Y - 6, w: 120, h: 46, tint: T.deep, alpha: this.fx.quiet ? 0.35 : 0.7, add: true });
      this.put({ tex: tideFx('ganzo'), x, y: GROUND_Y - 25 + Math.sin(q.age * 0.9) * 2, w: 80, flip });
    } else if (q.reflected) this.put({ tex: tideFx('guard'), x, y, w: 54, rot: q.age * 0.12, alpha: 0.55 });
  }
  /** 反射與招架有效期間的護光 */
  private stance(f: FighterState): void {
    if (!mine(f.char) || f.state !== 'attack' || !f.move) return;
    const m = moveOf(f.char, f.move), e = f.moveT - m.startup;
    if (!(m.reflect || m.parry) || e < 1 || e > m.active || f.segHit) return;
    const T = TIDE_TONE[f.char as TideId], x = f.x + 42 * f.facing, y = GROUND_Y - 84;
    this.put({ tex: VFX.glow, x, y, w: 120, tint: T.main, alpha: this.fx.quiet ? 0.3 : 0.6, add: true });
    this.put({ tex: tideFx('guard'), x, y, w: 66 + e * 3, rot: this.t * 0.05 * f.facing, alpha: 0.9 });
  }
  /** 牽錨：鎖鏈射到判定前緣，命中後連著對手一起收回；沒打中則自行收回 */
  private chain(f: FighterState, foe: FighterState, who: 0 | 1): void {
    if (f.char !== 'hayate' || f.state !== 'attack' || f.move !== 'hayate_special1') return;
    const m = moveOf(f.char, f.move), e = f.moveT - m.startup, far = m.box![0] + m.box![2];
    if (e < 1) return;
    const hooked = this.pull?.who === who, k = e === 1 ? 0.75 : e <= m.active ? 1 : Math.max(0, 1 - (e - m.active) / 9);
    const hand = e > m.active ? HAND_BACK : HAND.x, reach = hooked ? Math.max(hand + 4, Math.abs(foe.x - f.x) - 4) : hand + (far - hand) * k;
    if (reach <= hand + 3) return;
    const len = reach - hand, x0 = f.x + hand * f.facing, y = GROUND_Y + f.y + HAND.y, flip = f.facing === -1, UNIT = 37;
    // 以原圖鏈條逐段接起，最後一段只露出需要的長度
    for (let a = 0; a < len; a += UNIT) { const part = Math.min(1, (len - a) / UNIT); this.put({ tex: tideFx('chain'), x: x0 + a * f.facing, y, w: UNIT, crop: part, flip, ox: 0 }); }
    this.put({ tex: tideFx('sickle'), x: x0 + (len + 4) * f.facing, y: y + 3, w: 33, flip, rot: 0.75 * f.facing });
  }
  private put(o: Put): void {
    if (!this.scene.textures.exists(o.tex)) return;
    let im = this.pool[this.used++];
    if (!im) { im = this.scene.add.image(0, 0, o.tex); this.pool.push(im); this.layer.add(im); }
    const f = im.setTexture(o.tex).frame, ox = o.ox ?? 0.5;
    if (o.crop !== undefined && o.crop < 1) im.setCrop(0, 0, f.width * o.crop, f.height); else im.setCrop();
    im.setVisible(true).setBlendMode(o.add ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL).setFlipX(o.flip ?? false).setOrigin(o.flip ? 1 - ox : ox, 0.5).setPosition(o.x - this.cam, o.y)
      .setScale(o.w / f.width, (o.h ?? (o.w * f.height) / f.width) / f.height).setRotation(o.rot ?? 0).setTint(o.tint ?? 0xffffff).setAlpha(o.alpha ?? 1);
  }
}
