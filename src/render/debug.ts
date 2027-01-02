import type Phaser from 'phaser';
import { shotCore } from '../core/projectiles';
import { castBoxes } from '../core/casts';
import { hitBox, hurtBoxes, pushBox } from '../core/boxes';
import { edgeNow, strikeOf, surfOf, weaponOf } from '../core/weapon';
import { GROUND_Y } from '../data/constants';
import { moveOf } from '../data/moves';
import type { MatchState, WorldRect } from '../core/types';
import type { UiText } from './ui';

/** F2 除錯圖層：推擠框（黃）、受擊框（藍）、攻擊框（紅）、刀刃（綠；有效時為紅色膠囊）、腳底、狀態與步數。 */
export function drawDebug(g: Phaser.GameObjects.Graphics, s: MatchState, cam: number, labels: [UiText, UiText], on: boolean): void {
  g.clear(); labels.forEach((l) => l.show(on));
  if (!on) return;
  const box = (r: WorldRect, c: number): void => { g.fillStyle(c, 0.22).fillRect(r.x - cam, r.y + GROUND_Y, r.w, r.h).lineStyle(1, c, 1).strokeRect(r.x - cam, r.y + GROUND_Y, r.w, r.h); };
  for (const q of s.shots) { const c = shotCore(q); g.fillStyle(0xff4040, 0.22).fillEllipse(c.x - cam, c.y + GROUND_Y, c.rx * 2, c.ry * 2).lineStyle(1, 0xff4040, 1).strokeEllipse(c.x - cam, c.y + GROUND_Y, c.rx * 2, c.ry * 2); }
  for (const c of s.casts) castBoxes(c).forEach((b) => box(b, 0xff4040));
  s.f.forEach((f, i) => {
    const p = pushBox(f); if (p) box(p, 0xffe060);
    hurtBoxes(f).forEach((h) => box(h, 0x50a0ff));
    for (const q of surfOf(f)) if (q.box) box(q.box, 0xff4040);
    const h = hitBox(f), w = weaponOf(f), e = edgeNow(f), live = strikeOf(f, f.x, f.y); if (h && !(w && moveOf(f.char, f.move!).blade)) box(h, 0xff4040);
    if (w && e) {
      const c = live ? 0xff4040 : 0x50ff90, ax = e.ax - cam, ay = e.ay + GROUND_Y, bx = e.bx - cam, by = e.by + GROUND_Y;
      if (live) g.lineStyle(w.radius * 2, c, 0.45).lineBetween(ax, ay, bx, by).fillStyle(c, 0.45).fillCircle(ax, ay, w.radius).fillCircle(bx, by, w.radius);
      g.lineStyle(1, c, 1).lineBetween(ax, ay, bx, by);
    }
    g.fillStyle(0xffffff).fillRect(Math.round(f.x - cam) - 4, GROUND_Y + Math.round(f.y), 9, 1).fillRect(Math.round(f.x - cam), GROUND_Y + Math.round(f.y) - 4, 1, 9);
    labels[i].set(`${f.state}${f.move ? ` ${f.move}` : ''}\n步 ${f.move ? f.moveT : f.t}　硬直 ${f.stun}\nx ${f.x.toFixed(1)}　y ${f.y.toFixed(1)}`);
  });
}
