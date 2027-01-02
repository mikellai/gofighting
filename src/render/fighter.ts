import Phaser from 'phaser';
import { GROUND_Y } from '../data/constants';
import type { CharId, FighterState } from '../core/types';
import { fighterTex, manifestOf, SHADOW_RES, type Pal } from '../services/assets';
import { moveOf } from '../data/moves';
import { isLow, poseOf } from './anim';

export class FighterView {
  readonly sprite: Phaser.GameObjects.Image;
  readonly shadow: Phaser.GameObjects.Image;
  flash = 0;
  private lastAnim = '';
  private shown: { id: number; anim: string; index: number } | null = null;
  constructor(scene: Phaser.Scene, readonly char: CharId, readonly pal: Pal) {
    this.shadow = scene.add.image(0, GROUND_Y + 1, 'shadow0').setScale(1 / SHADOW_RES);
    this.sprite = scene.add.image(0, 0, fighterTex(char, pal, manifestOf(char).rects[0][4] ?? 0), 'f0');
  }
  frame(i: number, x: number, y: number, facing: 1 | -1): void {
    const m = manifestOf(this.char);
    const r = m.rects[i], p = m.pivots[i];
    // 翻轉以腳底錨點為軸
    this.sprite.setTexture(fighterTex(this.char, this.pal, r[4] ?? 0), `f${i}`).setFlipX(facing === -1).setScale(m.scales?.[i] ?? 1 / (m.pageScale?.[r[4] ?? 0] ?? m.scale ?? 1))
      .setOrigin(facing === 1 ? p[0] / r[2] : 1 - p[0] / r[2], p[1] / r[3]).setPosition(x, y);
  }
  update(f: FighterState, cam: number, clock: number, stopped = false, freeze = 0, foe?: FighterState): void {
    const m = manifestOf(this.char);
    const pose = poseOf(f, m, clock, stopped, freeze, foe);
    if (pose.anim === 'crouchIn' && isLow(this.lastAnim)) { pose.anim = 'crouch'; pose.index = 0; }
    this.lastAnim = pose.anim;
    // 同一次出招的影格只前進不倒退，避免停頓結束後閃回拖影格
    if (f.state !== 'attack') this.shown = null;
    else {
      const p = this.shown;
      // 連打演出會重複使用同一格，由關鍵格表指定；飛行為循環動作
      const m = f.move ? moveOf(f.char, f.move) : null;
      if (p && p.id === f.attackId && p.anim === pose.anim && !m?.rush && !m?.fly) pose.index = Math.max(pose.index, p.index);
      this.shown = { id: f.attackId, anim: pose.anim, index: pose.index };
    }
    const x = f.x - cam;
    this.frame(m.anims[pose.anim].frames[pose.index].f, x, GROUND_Y + f.y, pose.anim === 'wall' ? f.wallDir : f.facing);
    const lying = f.state === 'down' || f.state === 'ko';
    this.shadow.setTexture(`shadow${f.y < -40 ? 2 : f.y < -14 ? 1 : 0}`).setPosition(x - (lying ? 14 * f.facing : 0), GROUND_Y + 1);
    if (this.flash > 0) { this.flash--; this.sprite.setTintFill(0xfff0ca); } else this.sprite.clearTint();
  }
}
