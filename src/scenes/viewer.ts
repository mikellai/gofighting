import Phaser from 'phaser';
import { BaseScene } from './base';
import { FighterView } from '../render/fighter';
import { finalizeFighters, manifestOf, queueFighters, type Pal } from '../services/assets';
import { setBackdrop } from '../render/backdrop';
import { CHARS, CHAR_IDS } from '../data/moves';
import { place } from '../core/geometry';
import { HURT_CROUCH, HURT_STAND } from '../data/boxes';
import type { CharId } from '../core/types';
import type { NavEvent } from '../input/manager';
import type { UiText } from '../render/ui';

/** 開發用角色檢視器：/?viewer。方向鍵切換動作與影格，P1 的 LP／HP 切換播放與角色，按鈕可切換方向、配色、判定框。 */
export class ViewerScene extends BaseScene {
  private v!: FighterView; private c: CharId = 'rex'; private pal: Pal = 'p1'; private ai = 0; private fi = 0; private t = 0; private play = true; private face: 1 | -1 = 1; private boxes = true;
  private g!: Phaser.GameObjects.Graphics; private info!: UiText;
  constructor() { super('Viewer'); }
  /** 一次只載入一位角色的圖集，換角時重新進入場景 */
  private get need() { return (['p1', 'p2'] as const).map((p) => [this.c, p] as const); }
  preload(): void { queueFighters(this, this.need); }
  protected build(): void {
    finalizeFighters(this, this.need); setBackdrop('off');
    this.add.rectangle(0, 0, 480, 270, 0x4a4668).setOrigin(0); this.add.rectangle(0, 228, 480, 42, 0x2c2846).setOrigin(0);
    this.v = undefined!; this.rebuild(); this.g = this.add.graphics(); this.info = this.ui.text(8, 6, '', { size: 9 });
    const btn = (x: number, t: string, f: () => void): void => { this.ui.text(x, 248, t, { size: 9, bg: '#101628' }); this.zone({ x, y: 244, w: 56, h: 24, tap: f }); };
    btn(8, '角色', () => { this.c = CHAR_IDS[(CHAR_IDS.indexOf(this.c) + 1) % CHAR_IDS.length]; this.ai = this.fi = this.t = 0; this.go('Viewer'); }); btn(66, '方向', () => { this.face = this.face === 1 ? -1 : 1; }); btn(124, '配色', () => { this.pal = this.pal === 'p1' ? 'p2' : 'p1'; this.rebuild(); });
    btn(182, '◀ 動作', () => this.anim(-1)); btn(240, '動作 ▶', () => this.anim(1)); btn(298, '◀ 逐格', () => this.stepF(-1)); btn(356, '逐格 ▶', () => this.stepF(1)); btn(414, '播放／框', () => { this.play = !this.play; if (this.play) this.boxes = !this.boxes; });
  }
  private rebuild(): void { this.v?.sprite.destroy(); this.v?.shadow.destroy(); this.v = new FighterView(this, this.c, this.pal); this.g?.setDepth(5); }
  private get names(): string[] { return Object.keys(manifestOf(this.c).anims); }
  private anim(d: number): void { const n = this.names.length; this.ai = (this.ai + d + n) % n; this.fi = this.t = 0; }
  private stepF(d: number): void { this.play = false; const n = manifestOf(this.c).anims[this.names[this.ai]].frames.length; this.fi = (this.fi + d + n) % n; }
  protected nav(e: NavEvent): void { if (e.a === 'up') this.anim(-1); if (e.a === 'down') this.anim(1); if (e.a === 'left') this.stepF(-1); if (e.a === 'right') this.stepF(1); if (e.a === 'ok') this.play = !this.play; }
  protected tick(): void { const a = manifestOf(this.c).anims[this.names[this.ai]]; if (this.play && ++this.t >= a.frames[this.fi].ticks) { this.t = 0; this.fi = (this.fi + 1) % a.frames.length; } }
  protected render(): void {
    const name = this.names[this.ai], a = manifestOf(this.c).anims[name], q = a.frames[this.fi], x = 240;
    this.v.frame(q.f, x, 228, this.face); this.v.shadow.setPosition(x, 229); this.g.clear();
    if (this.boxes) {
      const m = CHARS[this.c].moves[name];
      const d = (r: readonly [number, number, number, number], c: number): void => { const p = place(r, x, 228, this.face); this.g.lineStyle(1, c).strokeRect(p.x + 0.5, p.y + 0.5, p.w - 1, p.h - 1); };
      (m?.stance === 'crouch' || name.startsWith('crouch') ? HURT_CROUCH : HURT_STAND).forEach((r) => d(r, 0x50a0ff));
      if (m?.box && q.phase === 'a') d(m.box, 0xff4040);
    }
    this.g.fillStyle(0xffffff).fillRect(x - 5, 228, 11, 1).fillRect(x, 223, 1, 11);
    this.info.set(`${this.c}　${name}　影格 ${this.fi + 1}/${a.frames.length}　階段 ${q.phase}　${q.ticks} 步　${a.loop ? '循環' : '單次'}　${this.play ? '播放' : '逐格'}`);
  }
}
