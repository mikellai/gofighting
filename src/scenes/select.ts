import { BaseScene } from './base';
import { faceUrl, setBackdrop } from '../render/backdrop';
import { Portrait } from '../render/portrait';
import { CHARS, CHAR_IDS } from '../data/moves';
import { audio } from '../services/audio';
import { cycle, DIFFS, DIFF_LABEL, session, startLadder } from '../services/session';
import { settings } from '../services/settings';
import { layout } from '../services/layout';
import { input, type NavEvent } from '../input/manager';
import type { UiText } from '../render/ui';

const GAP = 2;
/** VS CPU 抽選對手：游標跳動的步數，與揭曉後停留的步數 */
const DRAW = 48, REVEAL = 48;
/** 桌機六欄兩列，放在兩側立繪胸口的高度；手機三欄四列，格子較大方便點選 */
const grid = (): { cols: number; cell: number; x: number; y: number } => (layout.isTouch && layout.isPhone ? { cols: 3, cell: 44, x: 172, y: 25 } : { cols: 6, cell: 42, x: 109, y: 119 });

export class SelectScene extends BaseScene {
  private g = grid();
  private cellXY(i: number): [number, number] { const { cols, cell, x, y } = this.g; return [x + (i % cols) * (cell + GAP), y + Math.floor(i / cols) * (cell + GAP)]; }
  private cursors: [UiText, UiText] | null = null;
  private cur: [number, number] = [0, 2]; private ready: [boolean, boolean] = [false, false];
  private diffStep = false; private toastT = 0; private startT = 0;
  private bust: Portrait[] = []; private names: UiText[] = []; private tags: UiText[] = []; private styles: UiText[] = [];
  private help!: UiText; private toast!: UiText; private diff!: UiText;
  constructor() { super('Select'); }
  private get mode() { return session.setup.mode; }

  protected build(): void {
    input.versus = this.mode === 'versus'; this.g = grid(); const CELL = this.g.cell;
    this.cur = [0, 2]; this.ready = [false, false]; this.diffStep = false; this.startT = 0; this.toastT = 0;
    this.bust = []; this.names = []; this.tags = []; this.styles = [];
    setBackdrop('menu');
    for (const i of [0, 1] as const) {
      const L = i === 0;
      this.ui.box(L ? 0 : 322, 0, 158, 270, { cls: 'bust-bg', layer: 'art' });
      this.bust.push(new Portrait(this.ui, L ? 0 : 322, 0, 158, 270, L));
      this.ui.box(L ? 0 : 322, 218, 158, 52, { cls: `plate s${i}` });
      this.names.push(this.ui.text(L ? 10 : 470, 230, '', { size: 23, display: true, align: L ? 'left' : 'right', color: L ? '#ffc890' : '#a5fae8' }));
      this.tags.push(this.ui.text(L ? 148 : 332, 234, '', { size: 13, display: true, align: L ? 'right' : 'left', color: L ? '#ff8748' : '#42dfcf' }));
      this.styles.push(this.ui.text(L ? 10 : 470, 252, '', { size: 8.5, align: L ? 'left' : 'right', color: '#cfd6ee' }));
    }
    const four = this.g.cols === 3;
    this.ui.text(240, four ? 4 : 13, 'SELECT FIGHTER', { size: four ? 14 : 17, display: true, align: 'center', color: '#ffffff' });
    CHAR_IDS.forEach((id, i) => {
      const [x, y] = this.cellXY(i);
      this.ui.box(x, y, CELL, CELL, { cls: 'cell', html: `<img src="${faceUrl(id)}" alt="${CHARS[id].name}" draggable="false">` });
      this.zone({ x, y, w: CELL + GAP, h: CELL + GAP, tap: () => this.tapCell(i), hover: () => { const w = this.active(); if (w !== null && !layout.isTouch && this.cur[w] !== i) this.move(w, i); } });
    });
    this.cursors = [this.ui.box(0, 0, CELL, CELL, { cls: 'cursor s0', html: '<b>P1</b>', z: 2 }), this.ui.box(0, 0, CELL, CELL, { cls: 'cursor s1', html: `<b>${this.who(1)}</b>`, z: 2 })];
    this.diff = this.ui.text(240, 208, '', { size: 11, align: 'center', min: 12 });
    this.toast = this.ui.text(240, 104, '', { size: 9.5, align: 'center', color: '#ffb070', min: 11, bg: '#101628' }).show(false);
    this.help = this.ui.text(240, 225, '', { size: 8, align: 'center', color: '#b8c2e0', w: 150, wrap: true, min: 10 });
    this.zone({ x: 163, y: 206, w: 50, h: 24, tap: () => { if (this.diffStep) this.setDiff(-1); } });
    this.zone({ x: 267, y: 206, w: 50, h: 24, tap: () => { if (this.diffStep) this.setDiff(1); } });
    this.zone({ x: 213, y: 206, w: 54, h: 24, tap: () => { if (this.diffStep) this.launch(); } });
    this.zone({ x: 200, y: 244, w: 80, h: 24, tap: () => this.back(this.ready[1] ? 1 : 0) });
    this.ui.text(240, 250, '◀ 返回', { size: 9, align: 'center', color: '#b8c2e0', min: 11 });
    session.setup.difficulty = settings.value.difficulty;
    this.refresh(); audio.music(true);
  }
  private who(w: 0 | 1): string { return w === 0 ? 'P1' : this.mode === 'versus' ? 'P2' : this.mode === 'cpu' ? 'CPU' : 'DUMMY'; }
  /** 目前輪到誰移動游標；雙人模式兩邊同時可動，觸控則依序。 */
  private active(): 0 | 1 | null { return !this.ready[0] ? 0 : !this.ready[1] ? 1 : null; }
  /** VS CPU 的對手在抽選結束前不公開 */
  private get secret(): boolean { return this.mode === 'cpu' && this.startT < DRAW; }
  private tapCell(i: number): void { const w = this.active(); if (w === null) return; this.move(w, i); this.confirm(w); }
  private move(w: 0 | 1, i: number): void { this.cur[w] = i; audio.play('move'); this.refresh(); }

  private confirm(w: 0 | 1): void {
    this.ready[w] = true; if (this.mode === 'cpu') this.ready[1] = true; audio.play('ok'); this.toastT = 0; this.toast.show(false);
    if (this.ready[0] && this.ready[1]) {
      if (this.mode === 'cpu') this.diffStep = true; else this.launch();
    }
    this.refresh();
  }
  private launch(): void {
    const a = CHAR_IDS[this.cur[0]], b = CHAR_IDS[this.cur[1]];
    if (!this.ready[0] || !this.ready[1] || this.startT) return;
    if (this.mode === 'versus' && layout.isTouch && !input.keyboardSeen && input.gamepads().length === 0) {
      this.ready[1] = false; audio.play('deny'); this.say('雙人對戰需要外接第二套控制器', 200); this.refresh(); return;
    }
    if (this.mode === 'cpu') startLadder(a); else { session.ladder = null; session.setup.p1 = a; session.setup.p2 = b; }
    this.startT = 1; audio.play('ok'); this.refresh();
  }
  private back(w: 0 | 1): void {
    if (this.startT) return;
    audio.play('back');
    if (this.diffStep) { this.diffStep = false; this.ready[1] = false; if (this.mode === 'cpu') this.ready[0] = false; }
    else if (this.mode === 'versus' ? this.ready[w] : this.ready[0]) { if (this.mode === 'versus') this.ready[w] = false; else this.ready[0] = false; }
    else { this.go('Title'); return; }
    this.refresh();
  }
  private setDiff(d: number): void { session.setup.difficulty = cycle(DIFFS, session.setup.difficulty, d); audio.play('move'); this.refresh(); }
  private say(t: string, ticks = 110): void { this.toast.set(t).show(true); this.toastT = ticks; }

  protected nav(e: NavEvent): void {
    if (this.startT) return;
    const shared = this.mode !== 'versus' || e.src === -1;
    const w = shared ? this.active() : (e.src as 0 | 1);
    if (this.diffStep) {
      if (e.a === 'left') this.setDiff(-1); else if (e.a === 'right') this.setDiff(1); else if (e.a === 'ok') this.launch(); else if (e.a === 'back' || e.a === 'pause') this.back(1);
      return;
    }
    if (e.a === 'back' || e.a === 'pause') { this.back(this.mode === 'versus' && e.src >= 0 ? (e.src as 0 | 1) : this.ready[1] ? 1 : 0); return; }
    if (w === null || this.ready[w]) return;
    const n = this.g.cols, rows = CHAR_IDS.length / n, i = this.cur[w], c = i % n, r = Math.floor(i / n);
    if (e.a === 'left') this.move(w, r * n + (c + n - 1) % n);
    else if (e.a === 'right') this.move(w, r * n + (c + 1) % n);
    else if (e.a === 'up' || e.a === 'down') this.move(w, ((r + (e.a === 'up' ? rows - 1 : 1)) % rows) * n + c);
    else if (e.a === 'ok') this.confirm(w);
  }
  private refresh(): void {
    for (const w of [0, 1] as const) {
      const id = CHAR_IDS[this.cur[w]];
      if (w === 1 && this.secret) { this.bust[1].box.css('opacity', '0'); this.names[1].set('???').css('opacity', '1'); this.styles[1].set('對手隨機登場').show(true); this.tags[1].set('CPU'); continue; }
      const hide = w === 1 && this.mode !== 'versus' && !this.ready[0];
      this.bust[w].set(id).box.css('opacity', hide ? '0.35' : '1');
      this.names[w].set(CHARS[id].name).css('opacity', hide ? '0.4' : '1');
      this.styles[w].set(`流派　${CHARS[id].style}`).show(!hide);
      this.tags[w].set(this.who(w) + (this.ready[w] ? ' OK' : ''));
    }
    this.diff.set(`◀　難度 ${DIFF_LABEL[session.setup.difficulty]}　▶`).show(this.diffStep && !this.startT);
    this.help.set(this.startT && this.mode === 'cpu' ? (this.secret ? '抽選對手中…' : `第 1 關　對手 ${CHARS[session.setup.p2].name}`) : this.diffStep ? '左右選擇難度，再按確認開戰'
      : this.mode === 'versus' ? 'P1、P2 各自移動游標並確認\nP1：WASD＋F　P2：方向鍵＋K'
      : !this.ready[0] ? '選擇你的角色' : '選擇訓練假人');
  }
  protected tick(): void {
    if (this.toastT > 0 && --this.toastT === 0) this.toast.show(false);
    if (!this.startT) return;
    this.startT++;
    if (this.mode !== 'cpu') { if (this.startT > 24) this.go('Battle'); return; }
    if (this.startT < DRAW) { if (this.startT % 5 === 0) { this.cur[1] = (this.cur[1] + 1 + Math.floor(Math.random() * (CHAR_IDS.length - 1))) % CHAR_IDS.length; audio.play('move'); } }
    else if (this.startT === DRAW) { this.cur[1] = CHAR_IDS.indexOf(session.setup.p2); audio.play('ok'); this.refresh(); }
    else if (this.startT > DRAW + REVEAL) this.go('Battle');
  }
  protected render(): void {
    const blink = Math.floor(this.clock / 10) % 2 === 1;
    for (const w of [0, 1] as const) {
      const c = this.cursors![w], [x, y] = this.cellXY(this.cur[w]);
      c.pos(x, y).show(!(w === 1 && (this.mode === 'cpu' ? !this.startT : this.mode !== 'versus' && !this.ready[0]))).cls('dim', !this.ready[w] && !blink && !this.startT).cls('ok', this.ready[w]);
    }
  }
}
