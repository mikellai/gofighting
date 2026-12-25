import { BaseScene } from './base';
import { setBackdrop } from '../render/backdrop';
import { audio } from '../services/audio';
import { cycle, DIFFS, DIFF_LABEL } from '../services/session';
import { ACTIONS, keyConflict, settings, type Action, type DeviceChoice, type Settings } from '../services/settings';
import { fullscreenSupported, layout, toggleFullscreen, type Zone } from '../services/layout';
import { input, type NavEvent } from '../input/manager';
import type { UiText } from '../render/ui';

interface Row { label: string; value: () => string; change?: (d: number) => void; act?: () => void }
const DEV: readonly DeviceChoice[] = ['auto', 'keyboard', 'pad1', 'pad2'];
const DEV_LABEL: Record<DeviceChoice, string> = { auto: '自動', keyboard: '鍵盤', pad1: '手把 1', pad2: '手把 2' };
export const ACT_LABEL: Record<Action, string> = { up: '上', left: '左', down: '下', right: '右', LP: '輕拳 LP', HP: '重拳 HP', LK: '輕腳 LK', HK: '重腳 HK' };
export const keyLabel = (c: string): string => ({ ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: '空白鍵' } as Record<string, string>)[c] ?? c.replace(/^Key|^Digit/, '').replace(/^Numpad/, '數字鍵盤 ');

export class OptionsScene extends BaseScene {
  private page: 'main' | 0 | 1 = 'main'; private sel = 0;
  private rows: Row[] = []; private els: UiText[] = []; private rowZones: Zone[] = []; private msg!: UiText; private hl!: UiText;
  private waiting = false; private pg = 0; private mainSel = 0; private mainPg = 0;
  constructor() { super('Options'); }
  protected build(): void {
    setBackdrop('menu');
    this.ui.box(76, 38, 328, 208, { cls: 'panel' });
    this.ui.text(240, 13, 'OPTIONS', { size: 21, display: true, align: 'center', color: '#ffffff' });
    this.hl = this.ui.box(80, 43, 320, 20, { cls: 'pick' }); this.els = []; this.rowZones = [];
    this.msg = this.ui.text(240, 250, '', { size: 8.5, align: 'center', color: '#b8c2e0' });
    this.page = 'main'; this.sel = this.pg = 0; this.waiting = false; this.show();
  }
  private set(p: Partial<Settings>): void { settings.update(p); }
  private mainRows(): Row[] {
    const v = (): Settings => settings.value;
    const vol = (k: 'music' | 'sfx'): Row => ({ label: k === 'music' ? '音樂音量' : '音效音量', value: () => '■'.repeat(v()[k]) + '□'.repeat(10 - v()[k]), change: (d) => this.set({ [k]: Math.max(0, Math.min(10, v()[k] + d)) }) });
    const dev = (p: 0 | 1): Row => ({ label: `P${p + 1} 裝置`, value: () => DEV_LABEL[v().devices[p]], change: (d) => { const x: Settings['devices'] = [...v().devices]; x[p] = cycle(DEV, x[p], d); this.set({ devices: x }); } });
    const r: Row[] = [
      { label: '電腦難度', value: () => DIFF_LABEL[v().difficulty], change: (d) => this.set({ difficulty: cycle(DIFFS, v().difficulty, d) }) },
      { label: '畫面震動', value: () => ['關閉', '標準', '強'][v().shake], change: (d) => this.set({ shake: cycle([0, 1, 2] as const, v().shake, d) }) },
      { label: '閃光減弱', value: () => (v().reduceFlash ? '開' : '關'), change: () => this.set({ reduceFlash: !v().reduceFlash }) },
    ];
    if (audio.available) r.push(vol('music'), vol('sfx'), { label: '靜音', value: () => (v().mute ? '開' : '關'), change: () => this.set({ mute: !v().mute }) });
    r.push(dev(0), dev(1));
    r.push({ label: 'P1 按鍵設定', value: () => '▶', act: () => this.open(0) }, { label: 'P2 按鍵設定', value: () => '▶', act: () => this.open(1) });
    if (fullscreenSupported()) r.push({ label: '全螢幕', value: () => (document.fullscreenElement ? '開' : '關'), act: () => { void toggleFullscreen().then(() => this.paint()); } });
    r.push({ label: '恢復預設', value: () => '', act: () => { settings.reset(); this.msg.set('已恢復預設設定'); } }, { label: '返回標題', value: () => '', act: () => this.leave() });
    return r;
  }
  private keyRows(p: 0 | 1): Row[] {
    const r: Row[] = ACTIONS.map((a) => ({ label: ACT_LABEL[a], value: () => keyLabel(settings.value.keys[p][a]), act: () => this.rebind(p, a) }));
    r.push({ label: '返回設定', value: () => '', act: () => this.leave() });
    return r;
  }
  private open(p: 0 | 1): void { this.mainSel = this.sel; this.mainPg = this.pg; this.pg = 0; this.page = p; this.sel = 0; this.show(); }
  private show(): void {
    this.ui.drop(this.els); this.dropZones(this.rowZones); this.els = []; this.rowZones = [];
    const all = this.page === 'main' ? this.mainRows() : this.keyRows(this.page);
    // 觸控時分頁，讓每列熱區達到 44 CSS px
    const per = layout.isTouch ? Math.max(3, Math.floor(200 / Math.ceil(44 / layout.scale))) - 1 : all.length;
    const pages = Math.ceil(all.length / per); this.pg %= pages;
    this.rows = all.slice(this.pg * per, (this.pg + 1) * per);
    if (pages > 1) this.rows.push({ label: `下一頁（${this.pg + 1}／${pages}）`, value: () => '▶', act: () => { this.pg = (this.pg + 1) % pages; this.sel = 0; this.show(); } });
    this.sel = Math.min(this.sel, this.rows.length - 1);
    const h = this.rowH();
    this.rows.forEach((r, i) => {
      const y = 44 + i * h, ty = y + Math.max(0, Math.floor((h - 16) / 2));
      this.els.push(this.ui.text(96, ty, r.label, { size: 9.5, min: 9 }), this.ui.text(384, ty, '', { size: 9.5, align: 'right', min: 9 }));
      const tap = (d: number) => (): void => { if (this.waiting) return; this.sel = i; this.use(d); };
      const hover = (): void => { if (this.sel !== i && !this.waiting) { this.sel = i; this.paint(); } };
      this.rowZones.push(this.zone({ x: 80, y: y - 1, w: 200, h, hover, tap: tap(-1) }), this.zone({ x: 280, y: y - 1, w: 122, h, hover, tap: tap(1) }));
    });
    this.msg.set(this.page === 'main' ? '左右調整，確認鍵進入' : `設定 P${this.page + 1} 按鍵：選取後按下新按鍵`);
    this.paint();
  }
  private rowH(): number { return Math.min(layout.isTouch ? 54 : 20, Math.floor(200 / this.rows.length)); }
  private paint(): void {
    this.rows.forEach((r, i) => { const on = i === this.sel; this.els[i * 2]?.color(on ? '#ffffff' : '#a9b4d6'); this.els[i * 2 + 1]?.set(on && this.waiting ? '請按新按鍵…' : r.change ? `◀ ${r.value()} ▶` : r.value()).color(on ? '#ffc070' : '#a9b4d6'); });
    const h = this.rowH();
    this.hl.pos(80, 43 + this.sel * h).size(320, h);
  }
  private use(d: number): void { const r = this.rows[this.sel]; if (r.act) { audio.play('ok'); r.act(); } else { r.change?.(d); audio.play('move'); } this.paint(); }
  private rebind(p: 0 | 1, a: Action): void {
    this.waiting = true; this.msg.set('按下新的按鍵，Esc 取消');
    input.captureKey((code) => {
      this.waiting = false; input.flush();
      if (code === 'Escape') this.msg.set('已取消');
      else {
        const c = keyConflict(settings.value, p, a, code);
        if (c === 'reserved') { this.msg.set(`${keyLabel(code)} 為系統保留鍵`); audio.play('deny'); }
        else if (c) { this.msg.set(`${keyLabel(code)} 已是 P${c.player + 1} 的「${ACT_LABEL[c.action]}」，未變更`); audio.play('deny'); }
        else { const keys: Settings['keys'] = [{ ...settings.value.keys[0] }, { ...settings.value.keys[1] }]; keys[p][a] = code; this.set({ keys }); this.msg.set(`已設定為 ${keyLabel(code)}`); audio.play('ok'); }
      }
      this.paint();
    });
  }
  private leave(): void { if (this.page === 'main') this.go('Title'); else { this.page = 'main'; this.sel = this.mainSel; this.pg = this.mainPg; this.show(); } }
  protected nav(e: NavEvent): void {
    if (this.waiting) return;
    const n = this.rows.length;
    if (e.a === 'up' || e.a === 'down') { this.sel = (this.sel + (e.a === 'up' ? n - 1 : 1)) % n; audio.play('move'); this.paint(); }
    else if ((e.a === 'left' || e.a === 'right') && this.rows[this.sel].change) this.use(e.a === 'left' ? -1 : 1);
    else if (e.a === 'ok') this.use(1);
    else if (e.a === 'back' || e.a === 'pause') { audio.play('back'); this.leave(); }
  }
}
