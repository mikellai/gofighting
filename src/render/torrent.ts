import Phaser from 'phaser';
import type { MatchState, SimEvent } from '../core/types';
import { edgeNow } from '../core/weapon';
import { GROUND_Y } from '../data/constants';
import { moveOf } from '../data/moves';
import { NAGI_TORRENT, SP1_WAVES, SP2_FX } from '../data/nagi';
import { TORRENT_TEX } from '../services/assets';
import type { ChiView } from './chi';
import type { ScreenShake } from './shake';
import { VFX } from './vfxtex';

const DEEP = 0x1f7f8c, MAIN = 0x5fe0e8, PALE = 0xe8fffb, TINTS = [0xffffff, PALE, MAIN], GOLD = [0xffffff, 0xffe08a, 0xff9a2e], RAGE = [0xffd24a, 0xff5a2a, 0xff2418];
/** 特效圖集的列，順序與素材包 FX01～FX11 相同；每列九格，一格對應 CELL 個邏輯單位 */
const FX = { slash: 0, cleave: 1, twister: 2, burst: 3, rise: 4, crack: 5, spark: 6, rage: 7, wave: 8, cross: 9, line: 10 } as const, N = 9, CELL = 148.2;
/** 刀身 76% 處：素材的特效定位點 */
const ANCHOR = 0.76, RAGE_SCALE = 1.15, RAGE_TINT = 0xffb46a;
/** 海浪劍氣：從刀前起浪並往前推進；浪尾（圖緣約在半寬的 0.9）與 NAGI 至少相隔這麼遠 */
const WAVE = { gap: 18, push: 2.6, size: [0.9, 1.05, 1.25] } as const, waveX = (w: number): number => WAVE.gap + w * 0.45;
const rnd = Phaser.Math.FloatBetween;
/** 刀光朝向：原圖彎月由左上到右下、凸面在左下。down 翻成前方下劈，up 翻成由下往上撩 */
const TURN = { down: { rot: Math.PI / 2, flipY: true, ox: -0.12, oy: -0.08 }, up: { rot: -Math.PI / 2, flipY: false, ox: -0.06, oy: 0.1 }, flat: { rot: 0, flipY: false, ox: -0.06, oy: -0.04 }, rise: { rot: 0, flipY: false, ox: -0.2, oy: -0.04 } } as const;
type Turn = keyof typeof TURN;
/** 普通斬擊的刀光：特效列、朝向、大小 */
const SLASH: Readonly<Record<string, readonly [row: number, turn: Turn, size: number]>> = {
  '5LP': [FX.slash, 'flat', 0.62], '2LP': [FX.slash, 'flat', 0.62], jLP: [FX.slash, 'flat', 0.62], '5MP': [FX.slash, 'flat', 0.9], '2MP': [FX.slash, 'flat', 0.9], jMP: [FX.slash, 'flat', 0.85],
  nagi_thrust: [FX.slash, 'flat', 0.8], nagi_ebb: [FX.slash, 'flat', 0.9], '5HP': [FX.cleave, 'down', 0.95], jHP: [FX.cleave, 'down', 0.9], '2HP': [FX.cleave, 'up', 0.95], nagi_crash: [FX.cleave, 'down', 1.05],
};
interface Put { tex: string; frame?: number; x: number; y: number; w: number; h?: number; rot?: number; tint?: number; alpha?: number; flip?: boolean; flipY?: boolean; add?: boolean }
/** mirror：圖左右相反，移動方向不變；push：每步往前推進的距離，且不會退到 who 身上；blade：出招期間跟著刀身定位點，之後留在角色身上；who：跟著角色；其餘固定在世界座標 */
interface Once { row: number; x: number; y: number; w: number; dir: 1 | -1; t: number; life: number; turn: Turn | null; who?: 0 | 1; blade?: number; tint?: number; push?: number; mirror?: boolean }

/** NAGI 的十一組素材特效與怒濤演出。只有龍捲與怒濤會循環，其餘由招式步數或命中事件各觸發一次；不參與任何判定。 */
export class TorrentView {
  readonly back: Phaser.GameObjects.Container; readonly front: Phaser.GameObjects.Container;
  dark = 0;
  private readonly pool: Phaser.GameObjects.Image[] = []; private used = 0; private t = 0; private cam = 0; private once: Once[] = [];
  /** 上一步還在場上的龍捲；消失時在原地爆開一次 */
  private seen = new Map<string, { x: number; y: number; w: number; dir: 1 | -1 }>();
  constructor(private readonly scene: Phaser.Scene, private readonly fx: ChiView, private readonly shake: ScreenShake) { this.back = scene.add.container(0, 0); this.front = scene.add.container(0, 0); }
  get count(): number { return this.once.length; }
  clear(): void { this.dark = 0; this.once = []; this.seen.clear(); }
  private play(row: number, x: number, y: number, size: number, dir: 1 | -1, life = 18, o: Partial<Once> = {}): void { this.once.push({ row, x, y, w: CELL * size, dir, t: 0, life, turn: null, ...o }); }
  private ring(x: number, y: number, size: number, to: number, life: number, tint: number, ratio = 1): void { this.fx.parts.emit({ tex: VFX.wave, x, y, life, size, to, ratio, tint, alpha: 0.8 }); }

  react(e: SimEvent, s: MatchState): void {
    switch (e.type) {
      case 'roundStart': this.clear(); break;
      case 'steel': this.spark(e.x, e.y, e.kind === 'clash' ? 0.85 : 0.7, s.f[e.who].facing); this.shake.hit(e.kind === 'clash' ? 3.4 : 2.6, 9); break;
      case 'parry': if (e.blade) { this.spark(e.x, e.y, 0.95, s.f[e.who].facing); this.ring(e.x, e.y, 16, 130, 16, PALE); this.shake.hit(3, 9); } break;
      case 'reflect': if (s.f[e.who].char === 'nagi') { this.spark(e.x, e.y, 0.8, s.f[e.who].facing); this.ring(e.x, e.y, 20, 120, 16, MAIN, 1.4); this.shake.hit(2.2, 7); } break;
      case 'surge': {
        const f = s.f[e.who], y = GROUND_Y + f.y - 70;
        this.ring(f.x, y, e.on ? 30 : 20, e.on ? 210 : 90, 20, e.on ? RAGE[1] : PALE); this.fx.sparkle(f.x, y, e.on ? 34 : 10, e.on ? 7 : 3.4, RAGE, 20);
        if (e.on) { this.fx.gust(f.x, 12, 4); this.shake.hit(4, 12); } break;
      }
      case 'hit': {
        const a = s.f[e.attacker]; if (a.char !== 'nagi' || e.area || e.shot) break;
        const m = moveOf(a.char, e.move), z = m.kind === 'super', rage = !!a.power && a.power > 1;
        this.fx.sparkle(e.x, e.y, z ? 22 : m.heavy ? 20 : 9, z ? 6.5 : m.heavy ? 6 : 4, rage ? RAGE : TINTS, 16);
        if (m.heavy || z) this.ring(e.x, e.y, 18, z && e.last ? 210 : 110, 15, rage ? RAGE[0] : PALE);
        if (rage && m.heavy) this.shake.hit(5.4, 13); else if (z) this.shake.hit(e.last && !m.lockTo ? 7.5 : 2.4, e.last && !m.lockTo ? 18 : 6);
        break;
      }
      default: break;
    }
  }
  private spark(x: number, y: number, size: number, dir: 1 | -1): void { this.play(FX.spark, x, y, size, dir, 16); this.fx.sparkle(x, y, 20, 6.4, GOLD, 18); }

  tick(s: MatchState): void {
    this.t++; let want = 0; const live = s.hitstop === 0 && s.freeze === 0;
    if (s.hitstop === 0) { for (const o of this.once) { o.t++; if (o.push) { o.x += o.push * o.dir; const min = s.f[o.who!].x + waveX(o.w) * o.dir; if ((o.x - min) * o.dir < 0) o.x = min; } } this.once = this.once.filter((o) => o.t < o.life && !(o.blade !== undefined && o.t < 3 && s.f[o.who!].attackId !== o.blade)); }
    const now = new Set<string>();
    for (const q of s.shots) if (q.kind === 'torrent') { const id = `${q.by ?? q.owner}:${q.atk}`; now.add(id); this.seen.set(id, { x: q.x, y: GROUND_Y + q.y, w: q.move.endsWith('_ex') ? NAGI_TORRENT.ex : 1, dir: q.dir }); }
    for (const [id, q] of this.seen) if (!now.has(id)) { this.seen.delete(id); if (q.x > -20 && q.x < 788) { this.play(FX.burst, q.x, q.y, q.w, q.dir); this.fx.sparkle(q.x, q.y, 16, 5, TINTS, 16); } }
    s.f.forEach((f, n) => {
      if (f.char !== 'nagi') return;
      const i = n as 0 | 1, foe = s.f[1 - n], m = f.state === 'attack' && f.move ? moveOf(f.char, f.move) : null, k = f.moveT;
      if (m?.kind === 'super') {
        want = m.rush ? (k < SP2_FX.final + 6 ? 0.5 : 0) : 0.62;
        if (k <= m.startup && !m.rush) this.fx.inhale(f.x, GROUND_Y + f.y - 74, 4, 40, 130, 16, TINTS);
        if (m.rush) this.shake.focus((f.x + foe.x) / 2 - this.cam, k >= SP2_FX.final - 10 && k < SP2_FX.final + 6 ? 1.08 : 1.03);
      }
      if (f.surge && live && this.t % 5 === 0) this.fx.parts.emit({ tex: VFX.streak, x: f.x + rnd(-22, 22), y: GROUND_Y + f.y - rnd(6, 60), vx: 0, vy: -rnd(0.8, 2.2), life: rnd(12, 22), size: rnd(8, 18), to: 3, ratio: 0.3, along: true, tint: RAGE[this.t % 3] });
      if (!m || !live) return;
      const at = (row: number, size: number, turn: Turn, life = 16): void => { const g = f.power && f.power > 1; this.play(row, 0, 0, size * (g ? RAGE_SCALE : 1), f.facing, life, { who: i, blade: f.attackId, turn, ...(g && { tint: RAGE_TINT }) }); }, hit = k === m.startup + 1, sl = SLASH[m.id], id = m.art?.id;
      if (hit && sl) at(...[sl[0], sl[2], sl[1]] as const, m.heavy ? 18 : 14);
      if ((id === 's2' || id === 's3') && hit) at(FX.rise, m.art!.ver === 'EX' ? 1.15 : m.art!.ver === 'H' ? 1.05 : 0.95, 'rise', 18);
      if (id === 's4' && m.lift && k === m.lift.to) { const e = edgeNow(f); this.play(FX.crack, e ? e.bx : f.x + 70 * f.facing, GROUND_Y - 40, m.art!.ver === 'EX' ? 1.1 : 0.9, f.facing); this.fx.gust(f.x + 60 * f.facing, 10, 3.4); this.shake.hit(4, 11); }
      if (m.focus && k <= m.startup) { this.fx.inhale(f.x, GROUND_Y + f.y - 70, 1, 30, 90, 16, RAGE); if (k % 12 === 0) this.ring(f.x, GROUND_Y - 2, 30, 110, 16, RAGE[1], 0.2); }
      if (m.id === 'nagi_sp1') { const w = SP1_WAVES.indexOf(k as 15); if (w >= 0) { const z = WAVE.size[w]; this.play(FX.wave, f.x + waveX(CELL * z) * f.facing, GROUND_Y + 4 - CELL * z * 0.42, z, f.facing, 22, { who: i, push: WAVE.push, mirror: true }); this.fx.gust(f.x + 70 * f.facing, 6, 3); } }
      if (m.rush) {
        const y = GROUND_Y + foe.y - 72;
        if (SP2_FX.cross.includes(k as 14)) this.play(FX.cross, foe.x, y, 0.95, f.facing, 14);
        if (k === SP2_FX.rise) this.play(FX.rise, f.x + 34 * f.facing, GROUND_Y - 84, 1.1, f.facing);
        if (k === SP2_FX.quake) { this.play(FX.crack, foe.x, GROUND_Y - 40, 1.1, f.facing); this.fx.gust(foe.x, 12, 4); this.shake.hit(5, 12); }
        if (k === SP2_FX.final) { this.play(FX.line, foe.x, GROUND_Y + Math.min(0, foe.y) - 50, 2.4, f.facing, 27); this.ring(foe.x, GROUND_Y - 50, 30, 300, 24, PALE, 0.5); this.fx.sparkle(foe.x, GROUND_Y - 50, 40, 8, TINTS, 24); this.shake.hit(9, 20); }
      }
    });
    this.dark += (want - this.dark) * (want > this.dark ? 0.4 : 0.06); if (this.dark < 0.01 && !want) this.dark = 0;
  }

  draw(s: MatchState, cam: number, sprites: readonly Phaser.GameObjects.Image[]): void {
    this.cam = cam; this.used = 0; const q = this.fx.quiet ? 0.5 : 1, loop = Math.floor(this.t / 3) % N;
    s.f.forEach((f, i) => {
      if (f.char !== 'nagi') return;
      if (f.surge) this.put({ tex: TORRENT_TEX, frame: FX.rage * N + loop, x: f.x, y: GROUND_Y + f.y - 74, w: CELL * 1.75, h: CELL * 1.15, alpha: (f.surge < 90 && this.t % 16 < 8 ? 0.45 : 0.9) * q }, this.back);
      const m = f.state === 'attack' && f.move ? moveOf(f.char, f.move) : null; if (!m) return;
      const fast = m.art?.id === 's3' && m.art.ver === 'EX' && m.motion && f.moveT >= m.motion.from && f.moveT <= m.startup + m.active + 4;
      if (fast || (m.lockTo && f.moveT > 2 && f.moveT < m.startup + m.active)) for (let k = 3; k > 0; k--) this.ghost(sprites[i], -k * 13 * f.facing, (0.4 - 0.1 * k) * q);
      // 反射與彈刀有效期間，刀身前的水光
      const e = f.moveT - m.startup;
      if ((m.reflect || m.deflect) && e >= 1 && e <= m.active && !f.segHit) this.put({ tex: VFX.glow, x: f.x + 46 * f.facing, y: GROUND_Y - 84, w: 110, tint: m.reflect ? MAIN : GOLD[1], alpha: 0.6 * q, add: true });
    });
    for (const p of s.shots) if (p.kind === 'torrent') {
      const w = CELL * (p.move.endsWith('_ex') ? NAGI_TORRENT.ex : 1), y = GROUND_Y + p.y;
      // 第四到第六格是成形後的龍捲，飛行中在這幾格來回循環
      this.put({ tex: VFX.glow, x: p.x, y, w: w * 0.8, tint: DEEP, alpha: 0.5 * q, add: true });
      this.put({ tex: TORRENT_TEX, frame: FX.twister * N + (p.age < 6 ? Math.floor(p.age / 2) : [3, 4, 5, 4][Math.floor(p.age / 3) % 4]), x: p.x, y, w, flip: p.dir === -1 });
    }
    for (const o of this.once) {
      let { x, y } = o; const T = o.turn ? TURN[o.turn] : null;
      if (o.blade !== undefined) {
        const f = s.f[o.who!], e = f.attackId === o.blade && o.t < 7 ? edgeNow(f) : null;
        if (e) { o.x = (e.ax + (e.bx - e.ax) * ANCHOR - f.x) * o.dir; o.y = e.ay + (e.by - e.ay) * ANCHOR - f.y; }
        x = f.x + o.x * o.dir; y = GROUND_Y + f.y + o.y;
      }
      if (T) { x += T.ox * o.w * o.dir; y += T.oy * o.w; }
      this.put({ tex: TORRENT_TEX, frame: o.row * N + Math.min(N - 1, Math.floor((o.t * N) / o.life)), x, y, w: o.w, flip: (o.dir === -1) !== !!o.mirror, flipY: T?.flipY, rot: (T?.rot ?? 0) * o.dir, tint: o.tint });
    }
    for (let i = this.used; i < this.pool.length; i++) this.pool[i].setVisible(false);
  }
  private image(tex: string, frame: string | number | undefined, add: boolean, to: Phaser.GameObjects.Container): Phaser.GameObjects.Image {
    let im = this.pool[this.used++]; if (!im) { im = this.scene.add.image(0, 0, tex); this.pool.push(im); }
    im.setTexture(tex, frame).setVisible(true).setFlipY(false).setBlendMode(add ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL); to.add(im); return im;
  }
  private ghost(sp: Phaser.GameObjects.Image, dx: number, alpha: number): void {
    this.image(sp.texture.key, sp.frame.name, false, this.back).setFlipX(sp.flipX).setOrigin(sp.originX, sp.originY).setRotation(0).setScale(sp.scaleX, sp.scaleY).setPosition(sp.x + dx, sp.y).setTintFill(MAIN).setAlpha(alpha);
  }
  private put(o: Put, to = this.front): void {
    if (!this.scene.textures.exists(o.tex)) return;
    const im = this.image(o.tex, o.frame, o.add ?? false, to), f = im.frame;
    im.setFlipX(o.flip ?? false).setFlipY(o.flipY ?? false).setOrigin(0.5).setPosition(o.x - this.cam, o.y).setScale(o.w / f.width, (o.h ?? (o.w * f.height) / f.width) / f.height).setRotation(o.rot ?? 0).setTint(o.tint ?? 0xffffff).setAlpha(o.alpha ?? 1);
  }
}
