import { BaseScene } from './base';
import { setBackdrop } from '../render/backdrop';
import { audio } from '../services/audio';
import { session, type Mode } from '../services/session';
import { assetUrl } from '../services/url';
import type { NavEvent } from '../input/manager';
import type { UiText } from '../render/ui';

const ITEMS: { label: string; desc: string; go: Mode | 'options' }[] = [
  { label: 'VS CPU', desc: '對手隨機登場，連戰十一關；落敗可選擇繼續挑戰', go: 'cpu' },
  { label: 'VERSUS', desc: '兩名玩家在同一台裝置對戰', go: 'versus' },
  { label: 'TRAINING', desc: '不限時間，練習指令與連段', go: 'training' },
  { label: 'OPTIONS', desc: '改鍵、難度、畫面與音量', go: 'options' },
];
/** 選單位置（邏輯單位；1 單位 = 1920×1080 設計稿的 4 px）。全部落在畫面左側，不碰到兩位角色。 */
const MENU = { x: 22, y: 98, w: 128, h: 26 };

/** 主選單：主視覺原圖在背景層，標題與選單是獨立的 HTML/CSS 圖層。 */
export class TitleScene extends BaseScene {
  private sel = 0; private rows: HTMLElement[] = []; private desc!: HTMLElement; private root!: UiText;
  constructor() { super('Title'); }
  protected build(): void {
    setBackdrop('title');
    this.root = this.ui.box(0, 0, 480, 270, { cls: 'title', html: `
      <h1><img src="${assetUrl('title/logo.svg')}" alt="GO FIGHTING" draggable="false"></h1>
      <nav role="menu">${ITEMS.map((it) => `<div class="item" role="menuitem"><svg viewBox="0 0 20 24" aria-hidden="true"><path d="M1 1 19 12 1 23Z"/></svg><span>${it.label}</span></div>`).join('')}</nav>
      <footer><p class="desc"></p><p class="keys"><b>Enter</b>確認<b>Esc</b>返回<b>↑↓</b>選擇</p></footer>` });
    this.rows = [...this.root.el.querySelectorAll<HTMLElement>('.item')]; this.desc = this.root.el.querySelector<HTMLElement>('.desc')!;
    const nav = this.root.el.querySelector<HTMLElement>('nav')!; nav.style.left = `calc(var(--u) * ${MENU.x})`; nav.style.top = `calc(var(--u) * ${MENU.y})`; nav.style.setProperty('--row', String(MENU.h));
    ITEMS.forEach((_, i) => this.zone({ x: MENU.x, y: MENU.y + i * MENU.h, w: MENU.w, h: MENU.h, hover: () => this.pick(i), tap: () => { this.pick(i); this.confirm(); } }));
    this.refresh(); audio.music(true);
  }
  private pick(i: number): void { if (i !== this.sel) { this.sel = i; audio.play('move'); this.refresh(); } }
  private refresh(): void {
    this.rows.forEach((r, i) => { r.classList.toggle('on', i === this.sel); r.setAttribute('aria-current', String(i === this.sel)); });
    this.desc.textContent = ITEMS[this.sel].desc;
  }
  private confirm(): void {
    audio.play('ok');
    const go = ITEMS[this.sel].go;
    if (go === 'options') { this.go('Options'); return; }
    session.setup.mode = go; this.go('Select');
  }
  protected nav(e: NavEvent): void {
    if (e.a === 'up') this.pick((this.sel + 3) % 4);
    else if (e.a === 'down') this.pick((this.sel + 1) % 4);
    else if (e.a === 'ok') this.confirm();
  }
}
