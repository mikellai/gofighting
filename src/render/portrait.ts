import type { CharId } from '../core/types';
import type { UiLayer, UiText } from './ui';
import { facesLeft, portraitUrl } from './backdrop';

/** 高解析角色立繪：放在獨立圖層，平滑取樣。left 表示放在畫面左側（面向右）。 */
export class Portrait {
  readonly box: UiText; private readonly img: HTMLImageElement; private id: CharId | '' = '';
  constructor(ui: UiLayer, x: number, y: number, w: number, h: number, private readonly left: boolean, o: { cls?: string; layer?: 'ui' | 'art'; z?: number } = {}) {
    this.box = ui.box(x, y, w, h, { cls: `portrait ${left ? 'pl' : 'pr'} ${o.cls ?? ''}`, layer: o.layer ?? 'art', z: o.z });
    this.img = document.createElement('img'); this.img.alt = ''; this.img.draggable = false; this.box.el.appendChild(this.img);
  }
  set(id: CharId): this {
    if (id === this.id) return this;
    this.id = id; this.img.src = portraitUrl(id); this.img.onerror = () => { this.img.style.visibility = 'hidden'; }; this.img.style.visibility = '';
    this.img.style.transform = facesLeft(id) === this.left ? 'scaleX(-1)' : ''; return this;
  }
}
