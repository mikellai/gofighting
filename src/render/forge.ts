import Phaser from 'phaser';
import { chainNow, RECALL } from '../core/hammer';
import { rushOf } from '../core/rush';
import type { FighterState, MatchState, MoveDef, SimEvent } from '../core/types';
import { edgeNow } from '../core/weapon';
import { GROUND_Y } from '../data/constants';
import { GANZO_RUSH_FX as RUSH } from '../data/ganzo';
import { GANZO_ARM_BOX, GANZO_MOUTH, GANZO_SOCKETS } from '../data/ganzohammer';
import { moveOf } from '../data/moves';
import { FORGE_TEX, HAMMER_TEX } from '../services/assets';
import type { ChiView } from './chi';
import type { ScreenShake } from './shake';
import { VFX } from './vfxtex';

const DEEP = 0xe8420c, MAIN = 0xffa34f, PALE = 0xfff0cc, TINTS = [0xffffff, 0xffe08a, MAIN, DEEP], N = 9;
/** 特效圖集的列，順序與素材包 FX01～FX16 相同；每列九格。BOX 為一格對應的邏輯單位（圖集 json 的 fxBox） */
const FX = { sweep: 0, chop: 1, wheel: 2, press: 3, crack: 4, flame: 5, white: 6, smoke: 7, arrive: 8, blast: 9, trail: 10, aura: 11, spark: 12, cyclone: 13, lava: 14, ruin: 15 } as const;
const BOX = [171.2, 168.8, 168.8, 168.8, 169.6, 168.8, 168.8, 168.8, 168.8, 168.8, 168.8, 168.8, 176, 205.6, 168.8, 168.8] as const;
/** 貼地特效：地面線在格子中央以下多少格高 */
const FLOOR: Readonly<Record<number, number>> = { [FX.chop]: 0.36, [FX.crack]: 0.27, [FX.blast]: 0.29, [FX.cyclone]: 0.36, [FX.lava]: 0.38, [FX.ruin]: 0.33, [FX.press]: 0.06 };
/** 兵器圖集的列：W01～W08 */
const ARM = { spin: 0, fly: 1, back: 2, link: 3, whip: 4, wrap: 5, molten: 6, inferno: 7 } as const;
const NAMES = ['W01', 'W02', 'W03', 'W04', 'W05', 'W06', 'W07', 'W08'] as const;
/** 鏈環的間距；一環的長度約 10.6，前後相扣 */
const PITCH = 8;
/** 循環的特效只在成形的幾格來回，不會一閃一滅 */
const LOOP = [2, 3, 4, 5, 4, 3] as const;
const rnd = Phaser.Math.FloatBetween, DEG = Math.PI / 180;
/** 握鎚揮擊的弧光：列、大小、旋轉（度，面向右） */
const SWING: Readonly<Record<string, readonly [row: number, size: number, rot: number]>> = {
  '5MP': [FX.trail, 0.45, 0], '2MP': [FX.trail, 0.45, 20], '5HP': [FX.sweep, 1, -75], jMP: [FX.sweep, 0.75, -60], jHP: [FX.sweep, 0.95, -35], ganzo_split: [FX.sweep, 1.1, -40], ganzo_reap: [FX.sweep, 1, 0], ganzo_s4_h_in: [FX.sweep, 1, -75],
};
interface Once { row: number; x: number; y: number; w: number; dir: 1 | -1; t: number; life: number; rot: number; /** 出招期間跟著鎚頭 */ who?: 0 | 1; id?: number }
interface Put { tex: string; frame?: number; x: number; y: number; w: number; rot?: number; tint?: number; alpha?: number; flip?: boolean; add?: boolean }

/**
 * GANZO 的戰鎚、鎖鏈與十六組素材特效。鎚頭只在核心的 hammer.mode 為 out 時畫，其他時候都在人物圖上，所以畫面上永遠只有一顆；
 * 被打斷時只畫收回中的鎖鏈。位置直接讀核心，和判定是同一組座標；這裡不參與任何判定。
 */
export class ForgeView {
  readonly back: Phaser.GameObjects.Container; readonly front: Phaser.GameObjects.Container;
  dark = 0;
  /** 測試與除錯用：這一張畫面上各自畫了幾顆離手的鎚頭、幾個鏈環 */
  readonly heads: [number, number] = [0, 0]; readonly links: [number, number] = [0, 0];
  private readonly pool: Phaser.GameObjects.Image[] = []; private used = 0; private t = 0; private cam = 0; private once: Once[] = [];
  constructor(private readonly scene: Phaser.Scene, private readonly fx: ChiView, private readonly shake: ScreenShake) { this.back = scene.add.container(0, 0); this.front = scene.add.container(0, 0); }
  get count(): number { return this.once.length; }
  clear(): void { this.dark = 0; this.once = []; }
  private play(row: number, x: number, y: number, size: number, dir: 1 | -1, life = 18, o: Partial<Once> = {}): void { this.once.push({ row, x, y, w: BOX[row] * size, dir, t: 0, life, rot: 0, ...o }); }
  /** 貼著地面播放 */
  private ground(row: number, x: number, size: number, dir: 1 | -1, life = 22): void { this.play(row, x, GROUND_Y + 3 - BOX[row] * size * FLOOR[row], size, dir, life); }
  private ring(x: number, y: number, size: number, to: number, life: number, tint: number, ratio = 1): void { this.fx.parts.emit({ tex: VFX.wave, x, y, life, size, to, ratio, tint, alpha: 0.8 }); }

  react(e: SimEvent, s: MatchState): void {
    if (e.type === 'roundStart') { this.clear(); return; }
    if (e.type === 'steel' && s.f.some((f) => f.char === 'ganzo')) { this.play(FX.spark, e.x, e.y, 0.7, 1, 16); return; }
    const who = e.type === 'hit' || e.type === 'block' ? e.attacker : 'who' in e ? e.who : null;
    if (who === null || s.f[who].char !== 'ganzo') return;
    const f = s.f[who];
    switch (e.type) {
      case 'parry': this.play(FX.spark, e.x, e.y, 0.9, f.facing, 18); this.shake.hit(3, 8); break;
      case 'chain': if (e.on === 'quench') { this.play(FX.spark, e.x, e.y, 0.55, f.facing, 16); this.ring(e.x, e.y, 16, 90, 14, MAIN); } else this.fx.sparkle(e.x, GROUND_Y + e.y, e.on === 'recall' ? 10 : 6, 3, TINTS, 14); break;
      case 'warp': this.play(e.on === 'out' ? FX.smoke : FX.arrive, e.x, e.y - 72, 1.1, f.facing, e.on === 'out' ? 24 : 26); this.fx.gust(e.x, 7, 2.6); break;
      case 'surge': {
        const y = GROUND_Y + f.y - 70; this.ring(f.x, y, e.on ? 30 : 20, e.on ? 220 : 90, 20, e.on ? DEEP : PALE); this.fx.sparkle(f.x, y, e.on ? 34 : 10, e.on ? 7 : 3.4, TINTS, 20);
        if (e.on) { this.ground(FX.lava, f.x, 1, f.facing, 28); this.shake.hit(4.4, 13); } break;
      }
      case 'hit': {
        if (e.shot || e.area) break;
        const m = moveOf(f.char, e.move), z = m.kind === 'super', big = m.heavy || z;
        this.fx.sparkle(e.x, e.y, big ? 20 : 9, big ? 6 : 4, TINTS, 16);
        if (m.id.startsWith('ganzo_s2')) { this.play(FX.press, e.x, e.y, 0.85, f.facing, 18); this.shake.hit(4, 9); break; }
        if (big || m.id.startsWith('ganzo_s6') || m.id === 'ganzo_s4_h_in') this.play(FX.spark, e.x, e.y, z ? 0.6 : 0.75, f.facing, 15);
        if (big) this.ring(e.x, e.y, 18, 110, 15, PALE);
        this.shake.hit(z ? 2.6 : m.heavy ? 5.4 : m.kind === 'special' ? 2.4 : 1.2, z ? 7 : m.heavy ? 13 : 6);
        break;
      }
      case 'block': if (moveOf(f.char, e.move).heavy) this.shake.hit(2.6, 7); break;
      default: break;
    }
  }

  tick(s: MatchState): void {
    this.t++; let want = 0; const live = s.hitstop === 0 && s.freeze === 0;
    if (s.hitstop === 0) { for (const o of this.once) o.t++; this.once = this.once.filter((o) => o.t < o.life && !(o.id !== undefined && s.f[o.who!].attackId !== o.id)); }
    s.f.forEach((f, n) => {
      if (f.char !== 'ganzo') return;
      const i = n as 0 | 1, foe = s.f[1 - n], m = f.state === 'attack' && f.move ? moveOf(f.char, f.move) : null, k = f.moveT, d = f.facing;
      if (m?.kind === 'super') {
        want = m.rush ? (k < RUSH.lava + 8 ? 0.5 : 0) : 0.6;
        if (k <= m.startup && !m.rush) this.fx.inhale(f.x, GROUND_Y - 74, 4, 40, 130, 16, TINTS);
        if (m.rush) this.shake.focus((f.x + foe.x) / 2 - this.cam, k >= RUSH.chase - 10 && k < RUSH.lava + 8 ? 1.08 : 1.03);
      }
      if (!live) return;
      if (f.surge && this.t % 5 === 0) this.fx.parts.emit({ tex: VFX.streak, x: f.x + rnd(-26, 26), y: GROUND_Y + f.y - rnd(6, 60), vx: 0, vy: -rnd(0.8, 2.2), life: rnd(12, 22), size: rnd(8, 18), to: 3, ratio: 0.3, along: true, tint: TINTS[this.t % 4] });
      if (!m) return;
      const q = k - m.startup, hit = q === 1, sw = SWING[m.id], id = m.art?.id;
      if (hit && sw) this.play(sw[0], 0, 0, sw[1], d, m.heavy ? 18 : 14, { who: i, id: f.attackId, rot: sw[2] * DEG });
      if (m.id === '5HP' && hit) this.fx.gust(f.x + 70 * d, 5, 2.4);
      if (m.id === '2HP' && hit) this.ground(FX.crack, f.x + 120 * d, 0.7, d, 18);
      if (m.id === 'ganzo_split' && q === 3) { this.ground(FX.chop, f.x + 78 * d, 0.95, d, 20); this.ground(FX.crack, f.x + 78 * d, 0.9, d, 24); this.fx.gust(f.x + 78 * d, 10, 3.4); this.shake.hit(4.4, 10); }
      if (m.id === 'ganzo_stomp' && hit) { this.ground(FX.crack, f.x + 40 * d, 0.85, d, 22); this.fx.gust(f.x + 40 * d, 8, 3); this.shake.hit(3, 8); }
      if (k === 1 && m.id.startsWith('ganzo_s2') && m.id.endsWith('_land')) { this.ground(FX.press, f.x + 10 * d, 1.1, d, 20); this.ground(FX.crack, f.x + 10 * d, 0.9, d, 24); this.fx.gust(f.x, 12, 3.6); this.shake.hit(4.4, 10); }
      if (id === 's6' && !m.rush && hit) this.play(FX.trail, 0, 0, 0.7, d, 16, { who: i, id: f.attackId });
      if (m.focus && k <= m.startup) { this.fx.inhale(f.x, GROUND_Y - 70, 1, 30, 90, 16, TINTS); if (k % 12 === 0) this.ring(f.x, GROUND_Y - 2, 30, 110, 16, DEEP, 0.2); }
      if (id === 's5' && m.rush) {
        const x = f.x + 52 * d, ex = m.rush.beats.length > 1;
        if (k === m.rush.beats[0]) { this.ground(FX.blast, x, 1.05, d, 24); this.fx.gust(x, 14, 4.4); this.shake.hit(7, 15); }
        if (ex && k === m.rush.beats[1]) { this.ground(FX.ruin, x, 1.2, d, 28); this.ring(x, GROUND_Y - 30, 30, 220, 20, PALE, 0.6); this.shake.hit(8, 18); }
      }
      if (m.id === 'ganzo_sp1') {
        const c = m.hits[6].from, z = m.hits[7].from;
        if (q === 2) this.ground(FX.cyclone, f.x, 1.25, d, 60);
        if (q === c) { this.play(FX.trail, f.x + 110 * d, GROUND_Y - 80, 1.3, d, 16); this.shake.hit(5, 10); }
        if (q === z) { const x = f.x + 150 * d; this.ground(FX.ruin, x, 1.6, d, 32); this.ring(x, GROUND_Y - 40, 30, 300, 24, PALE, 0.5); this.fx.sparkle(x, GROUND_Y - 50, 40, 8, TINTS, 24); this.fx.gust(x, 16, 5); this.shake.hit(9, 20); }
      }
      if (m.id === 'ganzo_sp2' && hit) this.play(FX.trail, 0, 0, 0.9, d, 16, { who: i, id: f.attackId });
      if (m.rush && m.kind === 'super') {
        const y = GROUND_Y + foe.y - 72, c = RUSH.smash.indexOf(k as 49);
        if (k === RUSH.belly) this.play(FX.press, foe.x, y, 0.8, d, 16);
        if (c >= 0) { this.play(c % 2 ? FX.spark : FX.sweep, foe.x - 6 * d, y, 0.85, d, 13, { rot: (c % 2 ? 0 : -75) * DEG }); this.shake.hit(3.4, 7); }
        if (k === RUSH.rise) { this.ground(FX.cyclone, foe.x, 1.1, d, 30); this.shake.hit(5, 10); }
        if (k === RUSH.chase) this.play(FX.wheel, foe.x, y, 0.95, d, 18);
        if (k === RUSH.slam) { this.ground(FX.chop, foe.x, 1.2, d, 20); this.ground(FX.crack, foe.x, 1.2, d, 26); this.fx.gust(foe.x, 14, 4.4); this.shake.hit(8, 16); }
        if (k === RUSH.lava) { this.ground(FX.lava, foe.x - 44, 0.95, 1, 30); this.ground(FX.lava, foe.x + 44, 0.95, -1, 30); this.ground(FX.ruin, foe.x, 1.7, d, 34); this.ring(foe.x, GROUND_Y - 50, 30, 320, 24, PALE, 0.5); this.fx.sparkle(foe.x, GROUND_Y - 50, 40, 8, TINTS, 24); this.shake.hit(10, 22); }
      }
    });
    this.dark += (want - this.dark) * (want > this.dark ? 0.4 : 0.06); if (this.dark < 0.01 && !want) this.dark = 0;
  }

  draw(s: MatchState, cam: number, sprites: readonly Phaser.GameObjects.Image[]): void {
    this.cam = cam; this.used = 0; this.heads[0] = this.heads[1] = this.links[0] = this.links[1] = 0; const q = this.fx.quiet ? 0.5 : 1, loop = LOOP[Math.floor(this.t / 4) % LOOP.length];
    s.f.forEach((f, n) => {
      if (f.char !== 'ganzo') return;
      const i = n as 0 | 1, d = f.facing, y = GROUND_Y + f.y, m = f.state === 'attack' && f.move ? moveOf(f.char, f.move) : null, e = m ? f.moveT - m.startup : 0;
      if (f.surge) this.cell(FX.aura, loop, f.x, y - 70, 1.05, d, (f.surge < 90 && this.t % 16 < 8 ? 0.3 : 0.6) * q, this.back);
      if (m?.focus && e <= 0) this.cell(FX.aura, Math.min(5, Math.floor(f.moveT / 12)), f.x, y - 70, 1.15, d, 0.75 * q, this.back);
      // 煙霧中隱身；現身的分身畫在對手另一側
      if (m?.ghost) sprites[n].setAlpha(f.moveT >= m.ghost.from ? Math.max(0, 1 - (f.moveT - m.ghost.from) / 4) : 1); else if (sprites[n].alpha !== 1) sprites[n].setAlpha(1);
      if (m?.id === 'ganzo_s4_ex_in' && f.moveT < m.startup + m.active + 10) this.clone(sprites[n], 2 * s.f[1 - n].x - f.x, y, d, f.moveT);
      if (m && e >= 1 && e <= m.active) {
        if (m.art?.id === 's1' || (m.id === 'ganzo_sp1' && e < m.hits[6].from)) this.put({ tex: FORGE_TEX, frame: FX.wheel * N + loop, x: f.x + 6 * d, y: y - 108, w: BOX[FX.wheel] * (m.kind === 'super' ? 1.55 : 1.2), rot: this.t * 0.18 * d, flip: d === -1, alpha: 0.6 * q }, this.back);
        if (m.art?.id === 's3') this.breath(f, m, e, q);
        if (m.deflect && !f.segHit) this.put({ tex: VFX.glow, x: f.x + 46 * d, y: y - 84, w: 110, tint: PALE, alpha: 0.6 * q, add: true });
      }
      this.hammer(f, i, s.f[1 - n], m, q);
    });
    for (const o of this.once) {
      let { x, y } = o;
      if (o.who !== undefined) { const f = s.f[o.who], e = o.t < 7 ? edgeNow(f) : null; if (e) { o.x = ((e.ax + e.bx) / 2 - f.x) * o.dir; o.y = (e.ay + e.by) / 2 - f.y; } else if (!o.x) { o.x = 60; o.y = -84; } x = f.x + o.x * o.dir; y = GROUND_Y + f.y + o.y; }
      this.put({ tex: FORGE_TEX, frame: o.row * N + Math.min(N - 1, Math.floor((o.t * N) / o.life)), x, y, w: o.w, flip: o.dir === -1, rot: o.rot * o.dir });
    }
    for (let i = this.used; i < this.pool.length; i++) this.pool[i].setVisible(false);
  }
  /** 火焰的尖端貼著嘴，長度即判定的射程 */
  private breath(f: FighterState, m: MoveDef, e: number, q: number): void {
    const t = GANZO_MOUTH.ganzo_s3.a, p = t[Math.min(t.length - 1, Math.floor(((e - 1) * t.length) / m.active))]!, ex = m.art!.ver === 'EX', row = ex ? FX.white : FX.flame;
    const reach = m.box![0] + m.box![2] - p[0], grow = Math.min(1, e / 7), w = (reach / 0.86) * (0.35 + 0.65 * grow), cel = e < 6 ? Math.floor(e / 2) : m.active - e < 5 ? 6 + Math.min(2, Math.floor((5 - (m.active - e)) / 2)) : [3, 4, 5, 4][Math.floor(e / 3) % 4];
    this.put({ tex: FORGE_TEX, frame: row * N + cel, x: f.x + (p[0] + w * 0.43) * f.facing, y: GROUND_Y + f.y + p[1] + w * 0.09, w, rot: 0.2 * f.facing, flip: f.facing === -1, alpha: 0.95 * Math.max(0.7, q) });
  }
  private clone(im: Phaser.GameObjects.Image, x: number, y: number, d: 1 | -1, k: number): void {
    const o = this.take(im.texture.key, this.front); o.setTexture(im.texture.key, im.frame.name).setFlipX(d === 1).setOrigin(1 - im.originX, im.originY).setScale(im.scaleX, im.scaleY).setPosition(x - this.cam, y).setRotation(0).setTint(0xff9a66).setAlpha(Math.min(0.8, k / 8)).setBlendMode(Phaser.BlendModes.NORMAL);
  }

  /** 離手的鎚頭與鎖鏈。核心的狀態決定畫不畫：out 畫鎖鏈與一顆鎚頭，back 只畫收回中的鎖鏈，held 都不畫 */
  private hammer(f: FighterState, i: 0 | 1, foe: FighterState, m: MoveDef | null, q: number): void {
    const h = f.hammer; if (!h) return; const d = f.facing;
    if (h.mode === 'back') {
      // 人物圖已握著戰鎚：只把鎖鏈尾端收回手邊，不再畫鎚頭
      const u = 1 - Math.min(1, h.t / RECALL), sx = f.x + 24 * d, sy = f.y - 84, ex = sx + (h.x - sx) * u * u, ey = sy + (h.y - sy) * u * u, len = Math.hypot(ex - sx, ey - sy);
      if (len > 40) this.chain(i, sx, sy, (sx + ex) / 2, (sy + ey) / 2 + 18, ex, ey); else if (len > 4) { const a = Math.atan2(ey - sy, ex - sx); this.arm(ARM.link, Math.min(8, Math.round(len / 5)), (sx + ex) / 2, (sy + ey) / 2, a, 1); this.links[i]++; }
      return;
    }
    const c = h.mode === 'out' ? chainNow(f, foe) : null; if (!c || !m) return;
    const art = m.chain?.art ?? 'fly', final = art === 'blaze' && f.moveT - m.startup >= m.hits[6].from, going = (h.x - h.px) * d >= -0.4, held = !!rushOf(f);
    // 爆氣中甩出的是熔岩鎚頭；超必殺轟擊為炎獄戰鎚
    const row = final ? ARM.inferno : f.surge && art === 'fly' && m.kind !== 'super' ? ARM.molten : art === 'spin' || art === 'blaze' ? ARM.spin : going && !held ? ARM.fly : ARM.back;
    const cel = row === ARM.spin ? Math.floor(f.moveT / 2) % N : row === ARM.inferno ? 2 + (Math.floor(this.t / 3) % 6) : Math.min(N - 1, Math.floor(h.t / 3));
    // 以面向右的座標計算旋轉：鏈環的方向對準鎖鏈的去向，左右鏡射時整張翻轉
    const [ax, ay] = GANZO_SOCKETS[NAMES[row]][cel], to = Math.atan2(c.cy - c.hy, (c.cx - c.hx) * d), rot = row === ARM.inferno ? 0 : to - Math.atan2(ay, ax), cos = Math.cos(rot), sin = Math.sin(rot);
    const ex = c.hx + (ax * cos - ay * sin) * d, ey = c.hy + (ax * sin + ay * cos);
    // 旋轉中的鎖鏈殘影
    if ((m.art?.id === 's1' || (art === 'blaze' && !final)) && f.moveT > m.startup) this.arm(ARM.whip, Math.floor(f.moveT / 2) % N, (c.sx + c.hx) / 2, (c.sy + c.hy) / 2, Math.atan2(c.hy - c.sy, (c.hx - c.sx) * d), d, 0.35 * q);
    this.chain(i, c.sx, c.sy, c.cx, c.cy, ex, ey);
    this.arm(row, cel, c.hx, c.hy, rot, d); this.heads[i]++;
    if (held) this.arm(ARM.wrap, Math.min(N - 1, Math.floor(f.moveT / 4)), foe.x, foe.y - 74, 0, d);
  }
  /** 二次貝茲曲線上等距排列的鏈環，相鄰兩環一正一側 */
  private chain(i: 0 | 1, sx: number, sy: number, cx: number, cy: number, ex: number, ey: number): void {
    const P = 24, at = (u: number): readonly [number, number] => { const v = 1 - u; return [v * v * sx + 2 * v * u * cx + u * u * ex, v * v * sy + 2 * v * u * cy + u * u * ey]; };
    let prev = at(0), left = PITCH / 2, n = 0;
    for (let k = 1; k <= P; k++) {
      const p = at(k / P), dx = p[0] - prev[0], dy = p[1] - prev[1], len = Math.hypot(dx, dy); let at0 = left;
      while (at0 <= len && n < 64) { const u = len ? at0 / len : 0; this.arm(ARM.link, 0, prev[0] + dx * u, prev[1] + dy * u, Math.atan2(dy, dx), 1); this.links[i]++; n++; at0 += PITCH; }
      left = at0 - len; prev = p;
    }
  }
  /** rot 為面向右時的旋轉；d 為 -1 時整張翻轉 */
  private arm(row: number, cel: number, x: number, y: number, rot: number, d: 1 | -1, alpha = 1): void { this.put({ tex: HAMMER_TEX, frame: row * N + cel, x, y: GROUND_Y + y, w: GANZO_ARM_BOX[row], rot: rot * d, flip: d === -1, alpha }); }
  private cell(row: number, cel: number, x: number, y: number, size: number, dir: 1 | -1, alpha: number, to = this.front): void { this.put({ tex: FORGE_TEX, frame: row * N + cel, x, y, w: BOX[row] * size, flip: dir === -1, alpha }, to); }
  private take(tex: string, to: Phaser.GameObjects.Container): Phaser.GameObjects.Image { let im = this.pool[this.used++]; if (!im) { im = this.scene.add.image(0, 0, tex); this.pool.push(im); } to.add(im); return im.setVisible(true); }
  private put(o: Put, to = this.front): void {
    // 缺圖時不畫，也不顯示替代方塊；檔名由載入流程記錄
    if (!this.scene.textures.exists(o.tex)) return;
    const im = this.take(o.tex, to);
    im.setTexture(o.tex, o.frame).setBlendMode(o.add ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL).setFlipX(o.flip ?? false).setOrigin(0.5).setPosition(o.x - this.cam, o.y).setScale(o.w / im.frame.width).setRotation(o.rot ?? 0).setTint(o.tint ?? 0xffffff).setAlpha(o.alpha ?? 1);
  }
}
