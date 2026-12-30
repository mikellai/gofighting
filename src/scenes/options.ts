import { BaseScene } from './base';
import { setBackdrop } from '../render/backdrop';
import { audio } from '../services/audio';
import { cycle, DIFFS, DIFF_LABEL } from '../services/session';
import { ACTIONS, assignKey, keyConflict, settings, stepVolume, type Action, type DeviceChoice, type Settings } from '../services/settings';
import { fullscreenSupported, layout, toggleFullscreen, type Zone } from '../services/layout';
import { input, type NavEvent } from '../input/manager';
import type { UiText } from '../render/ui';

interface Row { label: string; value: () => string; change?: (d: number) => void; act?: () => void }
const DEV: readonly DeviceChoice[] = ['auto', 'keyboard', 'pad1', 'pad2'];
const DEV_LABEL: Record<DeviceChoice, string> = { auto: '自動', keyboard: '鍵盤', pad1: '手把 1', pad2: '手把 2' };
export const ACT_LABEL: Record<Action, string> = { up: '上', left: '左', down: '下', right: '右', LP: '輕拳 LP', HP: '重拳 HP', LK: '輕腳 LK', HK: '重腳 HK' };
export const keyLabel = (c: string): string => ({ ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: '空白鍵', ShiftLeft: '左 Shift', ShiftRight: '右 Shift', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Backquote: '`' } as Record<string, string>)[c] ?? c.replace(/^Key|^Digit/, '').replace(/^Numpad/, '數字鍵盤 ');

export class OptionsScene extends BaseScene {
  private page: 'main' | 'audio' | 0 | 1 = 'main'; private sel = 0;
  private rows: Row[] = []; private els: UiText[] = []; private rowZones: Zone[] = []; private msg!: UiText; private hl!: UiText;
  /** 等待按鍵時墊在最下層的整頁熱區：點空白處取消 */
  private readonly blank: Zone = { x: 0, y: 0, w: 480, h: 270, tap: () => this.cancel() };
  private waiting = false; private pg = 0; private mainSel = 0; private mainPg = 0;
  constructor() { super('Options'); }
  protected build(): void {
    setBackdrop('menu');
    this.ui.box(76, 38, 328, 208, { cls: 'panel' });
    this.ui.text(240, 13, 'OPTIONS', { size: 21, display: true, align: 'center', color: '#ffffff' });
    this.hl = this.ui.box(80, 43, 320, 20, { cls: 'pick' }); this.els = []; this.rowZones = [];
    this.msg = this.ui.text(240, 250, '', { size: 8.5, align: 'center', color: '#b8c2e0' });
    this.page = 'main'; this.sel = this.pg = 0; this.waiting = false; this.show();
    // 全螢幕可能在點擊之後才真正切換，狀態文字跟著更新
    const fs = (): void => this.paint(); document.addEventListener('fullscreenchange', fs); this.events.once('shutdown', () => document.removeEventListener('fullscreenchange', fs));
  }
  private set(p: Partial<Settings>): void { settings.update(p); }
  private mainRows(): Row[] {
    const v = (): Settings => settings.value;
    const vol = (k: 'fxPower'): Row => ({ label: '場景特效強度', value: () => '■'.repeat(v()[k]) + '□'.repeat(10 - v()[k]), change: (d) => this.set({ [k]: Math.max(0, Math.min(10, v()[k] + d)) }) });
    const dev = (p: 0 | 1): Row => ({ label: `P${p + 1} 裝置`, value: () => DEV_LABEL[v().devices[p]], change: (d) => { const x: Settings['devices'] = [...v().devices]; x[p] = cycle(DEV, x[p], d); this.set({ devices: x }); } });
    const r: Row[] = [
      { label: '電腦難度', value: () => DIFF_LABEL[v().difficulty], change: (d) => this.set({ difficulty: cycle(DIFFS, v().difficulty, d) }) },
      { label: '畫面震動', value: () => ['關閉', '標準', '強'][v().shake], change: (d) => this.set({ shake: cycle([0, 1, 2] as const, v().shake, d) }) },
      { label: '閃光減弱', value: () => (v().reduceFlash ? '開' : '關'), change: () => this.set({ reduceFlash: !v().reduceFlash }) },
      { label: '場景特效', value: () => ({ high: '精細', low: '省效能', off: '關閉' })[v().fxQuality], change: (d) => this.set({ fxQuality: cycle(['off', 'low', 'high'] as const, v().fxQuality, d) }) }, vol('fxPower'),
    ];
    if (audio.available) r.push({ label: '音量設定', value: () => (v().mute ? '靜音中　▶' : '▶'), act: () => this.open('audio') });
    r.push(dev(0), dev(1));
    r.push({ label: 'P1 按鍵設定', value: () => '▶', act: () => this.open(0) }, { label: 'P2 按鍵設定', value: () => '▶', act: () => this.open(1) });
    if (fullscreenSupported()) r.push({ label: '全螢幕', value: () => (document.fullscreenElement ? '開' : '關'), act: () => { void toggleFullscreen().then(() => this.paint()); } });
    r.push({ label: '恢復預設', value: () => '', act: () => { settings.reset(); this.note('已恢復預設設定'); } }, { label: '返回標題', value: () => '', act: () => this.leave() });
    return r;
  }
  private audioRows(): Row[] {
    const v = (): Settings => settings.value;
    const vol = (k: 'master' | 'bgm' | 'env' | 'combat' | 'voice', label: string): Row => ({ label, value: () => `${'■'.repeat(Math.round(v()[k] / 10))}${'□'.repeat(10 - Math.round(v()[k] / 10))}　${v()[k]}%`, change: (d) => this.set({ [k]: stepVolume(v()[k], d) }) });
    return [vol('master', '主音量'), vol('bgm', '背景音樂'), vol('env', '環境音效'), vol('combat', '戰鬥音效'), vol('voice', '角色語音'),
      { label: '靜音', value: () => (v().mute ? '開' : '關'), change: () => this.set({ mute: !v().mute }) }, { label: '返回設定', value: () => '', act: () => this.leave() }];
  }
  private keyRows(p: 0 | 1): Row[] {
    const r: Row[] = ACTIONS.map((a) => ({ label: ACT_LABEL[a], value: () => keyLabel(settings.value.keys[p][a]), act: () => this.rebind(p, a) }));
    r.push({ label: '返回設定', value: () => '', act: () => this.leave() });
    return r;
  }
  private open(p: 'audio' | 0 | 1): void { this.mainSel = this.sel; this.mainPg = this.pg; this.pg = 0; this.page = p; this.sel = 0; this.show(); }
  private show(): void {
    this.ui.drop(this.els); this.dropZones(this.rowZones); this.els = []; this.rowZones = [];
    const all = this.page === 'main' ? this.mainRows() : this.page === 'audio' ? this.audioRows() : this.keyRows(this.page);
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
      const tap = (d: number) => (): void => { if (this.waiting) { const same = this.sel === i; this.cancel(); if (same) return; } this.sel = i; this.use(d); };
      const hover = (): void => { if (this.sel !== i && !this.waiting) { this.sel = i; this.paint(); } };
      this.rowZones.push(this.zone({ x: 80, y: y - 1, w: 200, h, hover, tap: tap(-1) }), this.zone({ x: 280, y: y - 1, w: 122, h, hover, tap: tap(1) }));
    });
    this.note(this.page === 'main' ? '左右調整，確認鍵進入' : this.page === 'audio' ? '左右調整音量，設定會自動保存' : `設定 P${this.page + 1} 按鍵：選取動作後按新按鍵，已使用的按鍵會互換`);
    this.paint();
  }
  private rowH(): number { return Math.min(layout.isTouch ? 54 : 20, Math.floor(200 / this.rows.length)); }
  private paint(): void {
    this.rows.forEach((r, i) => { const on = i === this.sel; this.els[i * 2]?.color(on ? '#ffffff' : '#a9b4d6'); this.els[i * 2 + 1]?.set(on && this.waiting ? '請按新按鍵…' : r.change ? `◀ ${r.value()} ▶` : r.value()).color(on ? '#ffc070' : '#a9b4d6'); });
    const h = this.rowH();
    this.hl.pos(80, 43 + this.sel * h).size(320, h);
  }
  private use(d: number): void { const r = this.rows[this.sel]; if (r.act) { audio.play('ok'); r.act(); } else { r.change?.(d); audio.play('move'); } this.paint(); }
  /** 等待新按鍵。按到已使用的鍵時兩個動作互換；點擊畫面、手把或觸控盤都能取消，不會卡在等待中 */
  private rebind(p: 0 | 1, a: Action): void {
    this.waiting = true; layout.zones.unshift(this.blank); this.msg.set(layout.isTouch && !input.keyboardSeen ? '請按實體鍵盤的新按鍵；點一下畫面取消' : '按下新的按鍵；Esc 或點一下畫面取消').color('#ffc070');
    input.captureKey((code) => {
      if (code === 'Escape') { this.cancel(); return; }
      this.endWait();
      const c = keyConflict(settings.value, p, a, code);
      if (c === 'reserved') { this.note(`${keyLabel(code)} 為系統保留鍵，請改用其他按鍵`); audio.play('deny'); }
      else {
        this.set({ keys: assignKey(settings.value.keys, p, a, code) }); audio.play('ok');
        this.note(c ? `已設定為 ${keyLabel(code)}，並與 P${c.player + 1} 的「${ACT_LABEL[c.action]}」互換` : `已設定為 ${keyLabel(code)}`);
      }
      this.paint();
    });
  }
  private note(t: string): void { this.msg.set(t).color('#b8c2e0'); }
  private endWait(): void { this.waiting = false; this.dropZones([this.blank]); input.captureKey(null); input.flush(); }
  private cancel(): void { this.endWait(); this.note('已取消'); this.paint(); }
  private leave(): void { if (this.page === 'main') this.go('Title'); else { this.page = 'main'; this.sel = this.mainSel; this.pg = this.mainPg; this.show(); } }
  protected nav(e: NavEvent): void {
    // 等待按鍵時鍵盤已被攔截，會到這裡的只有手把與觸控盤
    if (this.waiting) { this.cancel(); return; }
    const n = this.rows.length;
    if (e.a === 'up' || e.a === 'down') { this.sel = (this.sel + (e.a === 'up' ? n - 1 : 1)) % n; audio.play('move'); this.paint(); }
    else if ((e.a === 'left' || e.a === 'right') && this.rows[this.sel].change) this.use(e.a === 'left' ? -1 : 1);
    else if (e.a === 'ok') this.use(1);
    else if (e.a === 'back' || e.a === 'pause') { audio.play('back'); this.leave(); }
  }
}
