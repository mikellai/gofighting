import { BaseScene } from './base';
import { setBackdrop } from '../render/backdrop';
import { Portrait } from '../render/portrait';
import type { UiText } from '../render/ui';
import { CHARS } from '../data/moves';
import { audio } from '../services/audio';
import { session } from '../services/session';
import type { NavEvent } from '../input/manager';

export class ResultsScene extends BaseScene {
  private sel = 0; private labels: UiText[] = []; private hl!: UiText;
  constructor() { super('Results'); }
  protected build(): void {
    const { setup: st, summary: r } = session;
    const w = r?.winner ?? 0, char = w === 0 ? st.p1 : st.p2;
    this.sel = 0;
    setBackdrop('menu');
    const L = w === 0, x = L ? 206 : 24, col = L ? '#ff8748' : '#42dfcf';
    new Portrait(this.ui, L ? 0 : 290, 0, 190, 270, L).set(char);
    this.ui.box(L ? 0 : 290, 0, 190, 270, { cls: `win-edge s${w}` });
    this.ui.text(x, 24, L ? 'P1' : st.mode === 'cpu' ? 'CPU' : 'P2', { size: 17, display: true, color: col });
    this.ui.text(x, 44, `${CHARS[char].name} WINS`, { size: 46, display: true, color: '#ffffff' }).cls('hero', true);
    this.ui.text(x, 96, `ROUNDS  ${r?.wins[0] ?? 0} - ${r?.wins[1] ?? 0}`, { size: 18, display: true });
    this.ui.text(x, 116, `最高連擊　P1 ${r?.maxCombo[0] ?? 0} 擊　／　${st.mode === 'cpu' ? 'CPU' : 'P2'} ${r?.maxCombo[1] ?? 0} 擊`, { size: 10, min: 11, color: '#d5dbf0' });
    this.hl = this.ui.box(x - 4, 0, 232, 27, { cls: 'pick' });
    this.labels = [['REMATCH', '再戰'], ['SELECT', '重新選角'], ['TITLE', '主選單']].map(([en, zh], i) => {
      const y = 150 + i * 31;
      this.ui.text(x + 150, y + 1, zh, { size: 10, min: 11, color: '#cfd6ee' });
      this.zone({ x: x - 4, y: y - 5, w: 232, h: 31, hover: () => { this.sel = i; }, tap: () => { this.sel = i; this.confirm(); } });
      return this.ui.text(x + 18, y + 1, en, { size: 21, display: true });
    });
    audio.music(true);
  }
  private confirm(): void { audio.play('ok'); this.go(['Battle', 'Select', 'Title'][this.sel]); }
  protected nav(e: NavEvent): void {
    if (this.clock < 12) return;
    if (e.a === 'up' || e.a === 'down') { this.sel = (this.sel + (e.a === 'up' ? 2 : 1)) % 3; audio.play('move'); }
    else if (e.a === 'ok') this.confirm();
    else if (e.a === 'back' || e.a === 'pause') { audio.play('back'); this.go('Title'); }
  }
  protected render(): void {
    this.labels.forEach((l, i) => l.color(i === this.sel ? '#ffffff' : '#9fb0d0'));
    this.hl.css('top', `calc(var(--u) * ${145 + this.sel * 31})`);
  }
}
