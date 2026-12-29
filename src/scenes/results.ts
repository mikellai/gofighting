import { BaseScene } from './base';
import { faceUrl, setBackdrop } from '../render/backdrop';
import { Portrait } from '../render/portrait';
import type { UiText } from '../render/ui';
import { CHARS } from '../data/moves';
import { audio } from '../services/audio';
import { CONTINUE_SECONDS, isLast, type Ladder } from '../services/ladder';
import { ladder, nextStage, session, startLadder } from '../services/session';
import type { NavEvent } from '../input/manager';

/** 過關後自動進下一關的秒數 */
const NEXT_SECONDS = 5;
interface Item { en: string; zh: string; run: () => void }

/** 結算。VS CPU 闖關：獲勝接下一關，落敗倒數選擇繼續挑戰或認輸；其他對戰維持再戰選單。 */
export class ResultsScene extends BaseScene {
  private sel = 0; private labels: UiText[] = []; private hl!: UiText; private items: Item[] = []; private top = 150;
  /** 倒數剩餘步數；0 表示這個畫面不倒數 */
  private left = 0; private shown = -1; private count: UiText | null = null; private expire: () => void = () => {};
  private guard = 12; private losing = false;
  constructor() { super('Results'); }

  protected build(data?: unknown): void {
    this.sel = 0; this.labels = []; this.items = []; this.top = 150; this.left = 0; this.shown = -1; this.count = null; this.guard = 12; this.losing = false;
    setBackdrop('menu');
    const run = ladder(), won = (session.summary?.winner ?? 0) === 0;
    if (!run) this.single();
    else if ((data as { over?: boolean } | undefined)?.over) this.gameOver(run);
    else if (!won) this.askContinue(run);
    else if (isLast(run)) this.allClear(run);
    else this.stageClear(run);
    audio.music(true);
  }

  // ── 各種結算 ──
  private single(): void {
    const { setup: st, summary: r } = session, w = r?.winner ?? 0, x = this.frame(w, w === 0 ? st.p1 : st.p2), foe = st.mode === 'cpu' ? 'CPU' : 'P2';
    this.head(x, w === 0 ? 'P1' : foe, `${CHARS[w === 0 ? st.p1 : st.p2].name} WINS`, w);
    this.score(x, foe);
    this.menu(x, 150, [{ en: 'REMATCH', zh: '再戰', run: () => this.go('Battle') }, this.toSelect, this.toTitle]);
  }
  private stageClear(run: Ladder): void {
    const next = run.order[run.stage + 1], x = this.frame(0, run.me);
    this.head(x, `STAGE ${run.stage + 1} / ${run.order.length}`, 'STAGE CLEAR', 0); this.score(x, 'CPU');
    this.ui.box(x, 137, 44, 44, { cls: 'cell', html: `<img src="${faceUrl(next)}" alt="" draggable="false">` });
    this.ui.text(x + 54, 139, `第 ${run.stage + 2} 關對手`, { size: 10, min: 11, color: '#cfd6ee' });
    this.ui.text(x + 54, 153, CHARS[next].name, { size: 24, display: true, color: '#a5fae8' });
    const go = (): void => { nextStage(run); this.go('Battle'); };
    this.count = this.ui.text(x + 222, 153, '', { size: 24, display: true, align: 'right', color: '#ffc890' });
    this.menu(x, 200, [{ en: 'NEXT STAGE', zh: '下一關', run: go }, this.toTitle]); this.countdown(NEXT_SECONDS, go);
  }
  private allClear(run: Ladder): void {
    const x = this.frame(0, run.me);
    this.head(x, `${run.order.length} STAGES`, 'ALL CLEAR', 0); this.score(x, 'CPU');
    this.ui.text(x, 132, `擊敗全部 ${run.order.length} 位對手　繼續挑戰 ${run.continues} 次`, { size: 10, min: 11, color: '#ffc890' });
    this.menu(x, 158, [{ en: 'NEW RUN', zh: '再闖一輪', run: () => { startLadder(run.me); this.go('Battle'); } }, this.toSelect, this.toTitle]);
  }
  private askContinue(run: Ladder): void {
    const x = this.frame(0, run.me, true), giveUp = (): void => this.go('Results', { over: true });
    this.head(x, `STAGE ${run.stage + 1} / ${run.order.length}`, 'CONTINUE?', 0);
    this.ui.text(x, 98, `敗給 ${CHARS[session.setup.p2].name}，要繼續挑戰嗎？\n倒數結束視為認輸`, { size: 11, min: 11, color: '#d5dbf0' });
    this.count = this.ui.text(x + 222, 86, '', { size: 64, display: true, align: 'right', color: '#ffffff' }).cls('hero', true);
    this.menu(x, 180, [{ en: 'CONTINUE', zh: '繼續挑戰', run: () => { run.continues++; this.go('Battle'); } }, { en: 'GIVE UP', zh: '認輸', run: giveUp }]);
    // 落敗瞬間多半還在按鍵，稍等再接受輸入，避免誤選
    this.guard = 40; this.losing = true; this.countdown(CONTINUE_SECONDS, giveUp);
  }
  private gameOver(run: Ladder): void {
    const x = this.frame(0, run.me, true);
    this.head(x, `STAGE ${run.stage + 1} / ${run.order.length}`, 'GAME OVER', 0);
    this.ui.text(x, 100, `止步第 ${run.stage + 1} 關　擊敗 ${run.stage} 位對手\n繼續挑戰 ${run.continues} 次`, { size: 11, min: 11, color: '#d5dbf0' });
    this.menu(x, 150, [{ en: 'NEW RUN', zh: '重新挑戰', run: () => { startLadder(run.me); this.go('Battle'); } }, this.toSelect, this.toTitle]);
  }
  private readonly toSelect: Item = { en: 'SELECT', zh: '重新選角', run: () => this.go('Select') };
  private readonly toTitle: Item = { en: 'TITLE', zh: '主選單', run: () => this.go('Title') };

  // ── 版面 ──
  /** 立繪與邊框；回傳文字欄的左緣 */
  private frame(w: 0 | 1, char: keyof typeof CHARS, lost = false): number {
    const L = w === 0, p = new Portrait(this.ui, L ? 0 : 290, 0, 190, 270, L).set(char);
    if (lost) p.box.css('filter', 'grayscale(.85) brightness(.6)');
    this.ui.box(L ? 0 : 290, 0, 190, 270, { cls: `win-edge s${w}` });
    return L ? 206 : 24;
  }
  private head(x: number, small: string, big: string, w: 0 | 1): void {
    this.ui.text(x, 24, small, { size: 17, display: true, color: w === 0 ? '#ff8748' : '#42dfcf' });
    this.ui.text(x, 44, big, { size: 46, display: true, color: '#ffffff' }).cls('hero', true);
  }
  private score(x: number, foe: string): void {
    const r = session.summary;
    this.ui.text(x, 96, `ROUNDS  ${r?.wins[0] ?? 0} - ${r?.wins[1] ?? 0}`, { size: 18, display: true });
    this.ui.text(x, 116, `最高連擊　P1 ${r?.maxCombo[0] ?? 0} 擊　／　${foe} ${r?.maxCombo[1] ?? 0} 擊`, { size: 10, min: 11, color: '#d5dbf0' });
  }
  private menu(x: number, top: number, items: Item[]): void {
    this.items = items; this.top = top;
    this.hl = this.ui.box(x - 4, 0, 232, 27, { cls: 'pick' });
    this.labels = items.map(({ en, zh }, i) => {
      const y = top + i * 31;
      this.ui.text(x + 150, y + 1, zh, { size: 10, min: 11, color: '#cfd6ee' });
      this.zone({ x: x - 4, y: y - 5, w: 232, h: 31, hover: () => { this.sel = i; }, tap: () => { if (this.clock < this.guard) return; this.sel = i; this.confirm(); } });
      return this.ui.text(x + 18, y + 1, en, { size: 21, display: true });
    });
  }
  private countdown(seconds: number, expire: () => void): void { this.left = seconds * 60; this.expire = expire; }

  // ── 操作 ──
  private confirm(): void { audio.play('ok'); this.items[this.sel].run(); }
  protected nav(e: NavEvent): void {
    if (this.clock < this.guard) return;
    const n = this.items.length;
    if (e.a === 'up' || e.a === 'down') { this.sel = (this.sel + (e.a === 'up' ? n - 1 : 1)) % n; audio.play('move'); }
    else if (e.a === 'ok') this.confirm();
    // 倒數中返回只移到「認輸」，仍須確認
    else if ((e.a === 'back' || e.a === 'pause') && this.losing) { this.sel = 1; audio.play('move'); }
    else if (e.a === 'back' || e.a === 'pause') { audio.play('back'); this.go('Title'); }
  }
  protected tick(): void { if (this.left > 0 && --this.left === 0) this.expire(); }
  protected render(): void {
    this.labels.forEach((l, i) => l.color(i === this.sel ? '#ffffff' : '#9fb0d0'));
    this.hl.css('top', `calc(var(--u) * ${this.top - 5 + this.sel * 31})`);
    const s = Math.ceil(this.left / 60);
    if (this.count && s !== this.shown) { if (this.losing && this.shown > 0) audio.play('move'); this.shown = s; this.count.set(String(s)); }
  }
}
