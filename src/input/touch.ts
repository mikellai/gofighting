import { Btn, type ArtDef, type CharId } from '../core/types';
import { CHARS, moveOf } from '../data/moves';
import { layout } from '../services/layout';
import { input } from './manager';
import { SimplePad, type PadStyle, type SimpleKey } from './simple';
import type { TouchMode } from '../services/settings';

export type PadKind = 'dir' | 'atk' | 'six' | 'throw';
/** 右側面板：四鍵、六鍵經典、六鍵簡易 */
export type Panel = 'four' | TouchMode;
/** 摔技鍵等同輕拳＋輕腳同按；拉著後方向再按即為背摔 */
export const THROW_BITS = Btn.LP | Btn.LK;

/** 依觸點相對中心的位置換算按鍵。dir：八方向；atk：2×2 四鍵；six：3×2 六鍵。滑出面板外就放開。 */
export function touchBits(kind: PadKind, x: number, y: number, w: number, h: number): number {
  const dx = x / w - 0.5, dy = y / h - 0.5;
  if (kind === 'throw') return THROW_BITS;
  if (kind === 'six') {
    if (Math.abs(dx) > 0.62 || Math.abs(dy) > 0.68) return 0;
    const c = dx < -1 / 6 ? 0 : dx < 1 / 6 ? 1 : 2; return (dy < 0 ? [Btn.LP, Btn.MP, Btn.HP] : [Btn.LK, Btn.MK, Btn.HK])[c];
  }
  if (kind === 'atk') return dy < 0 ? (dx < 0 ? Btn.LP : Btn.HP) : dx < 0 ? Btn.LK : Btn.HK;
  if (Math.hypot(dx, dy) < 0.08) return 0;
  const s = Math.round(Math.atan2(dy, dx) / (Math.PI / 4));
  return (Math.abs(s) <= 1 ? Btn.R : 0) | (Math.abs(s) >= 3 ? Btn.L : 0) | (s >= 1 && s <= 3 ? Btn.D : 0) | (s <= -1 && s >= -3 ? Btn.U : 0);
}

/** 搖桿頭離中心的最遠距離（相對於觸控範圍的寬度；看得到的底盤是觸控範圍的 2/3） */
export const STICK_REACH = 0.2;
/** 搖桿頭跟著手指，超出範圍時停在邊緣；回傳相對中心的比例 */
export function stickAt(x: number, y: number, w: number, h: number): [number, number] {
  const dx = x / w - 0.5, dy = y / h - 0.5, k = Math.min(1, STICK_REACH / (Math.hypot(dx, dy) || 1));
  return [dx * k, dy * k];
}

/** 以 pointerId 分開追蹤每根手指，合併後寫入觸控鎖存。 */
export class TouchTracker {
  private readonly fingers = new Map<number, number>();
  constructor(private readonly out: (mask: number, t?: number) => void) {}
  set(id: number, bits: number, t?: number): void { this.fingers.set(id, bits); this.emit(t); }
  end(id: number, t?: number): void { if (this.fingers.delete(id)) this.emit(t); }
  has(id: number): boolean { return this.fingers.has(id); }
  clear(): void { this.fingers.clear(); this.emit(); }
  private emit(t?: number): void { let m = 0; for (const b of this.fingers.values()) m |= b; this.out(m, t); }
}

let root: HTMLElement | null = null;
let tracker: TouchTracker | null = null;
/** 搖桿歸位並放掉目前的手指 */
let home: () => void = () => {};

export function installTouch(): void {
  if (root) return;
  root = document.getElementById('touch');
  if (!root) return;
  const t = (tracker = new TouchTracker((m, at) => { input.touch.replace(m, at); navFrom(m); paint(m); }));
  // 觸控盤也能操作選單：方向移動、LP 確認、HP 返回
  let prev = 0;
  const navFrom = (m: number): void => {
    const d = m & ~prev; prev = m;
    if ((d & THROW_BITS) === THROW_BITS) return;
    for (const [b, a] of [[Btn.U, 'up'], [Btn.D, 'down'], [Btn.L, 'left'], [Btn.R, 'right'], [Btn.LP, 'ok'], [Btn.HP, 'back']] as const) if (d & b) input.pushNav({ a, src: -1 });
  };
  const cells = [...root.querySelectorAll<HTMLElement>('[data-bit]')];
  const stick = root.querySelector<HTMLElement>('.pad-dir')!, knob = stick.querySelector<HTMLElement>('b')!;
  const lean = (x: number, y: number): void => { knob.style.left = `${50 + x * 100}%`; knob.style.top = `${50 + y * 100}%`; };
  const paint = (m: number): void => {
    cells.forEach((c) => { const b = Number(c.dataset.bit); c.classList.toggle('on', (m & b) === b); });
    stick.classList.toggle('on', (m & 15) !== 0); if (!(m & 15)) lean(0, 0);
  };
  // 固定搖桿：依手指相對底盤中心的位置，一按就出方向；同時只認一根手指
  let holder: number | null = null;
  home = (): void => { holder = null; stick.classList.remove('held'); lean(0, 0); };
  const steer = (e: PointerEvent): void => { const q = layout.local(stick, e.clientX, e.clientY); t.set(e.pointerId, touchBits('dir', q.x, q.y, q.w, q.h), e.timeStamp); lean(...stickAt(q.x, q.y, q.w, q.h)); };
  stick.addEventListener('pointerdown', (e) => {
    e.preventDefault(); if (holder !== null) return;
    try { stick.setPointerCapture(e.pointerId); } catch { /* 合成事件沒有可捕捉的指標 */ }
    holder = e.pointerId; stick.classList.add('held');
    steer(e);
  });
  stick.addEventListener('pointermove', (e) => { if (e.pointerId === holder) steer(e); });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) stick.addEventListener(n, (e) => { if (e.pointerId === holder) { t.end(e.pointerId, e.timeStamp); home(); } });
  stick.addEventListener('contextmenu', (e) => e.preventDefault());
  for (const kind of ['atk', 'six', 'throw'] as const) {
    const el = root.querySelector<HTMLElement>(`.pad-${kind}`)!;
    const upd = (e: PointerEvent): void => {
      const q = layout.local(el, e.clientX, e.clientY);
      t.set(e.pointerId, touchBits(kind, q.x, q.y, q.w, q.h), e.timeStamp);
    };
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch { /* 合成事件沒有可捕捉的指標 */ } upd(e); });
    el.addEventListener('pointermove', (e) => { if (t.has(e.pointerId)) upd(e); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(n, (e) => t.end(e.pointerId, e.timeStamp));
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  installEasy(root.querySelector<HTMLElement>('.pad-easy')!);
  const p = root.querySelector<HTMLElement>('.pad-pause')!;
  p.addEventListener('pointerdown', (e) => { e.preventDefault(); input.pushNav({ a: 'pause', src: -1 }); });
}
/** 簡易模式：每根手指只操作按下時的那一顆，位移換成畫面方向後交給 SimplePad 辨識 */
const easy = new SimplePad();
function installEasy(el: HTMLElement): void {
  const from = new Map<number, [number, number]>();
  const at = (e: PointerEvent): [number, number] => { const q = layout.local(el, e.clientX, e.clientY); return [q.x, q.y]; };
  const paint = (): void => { const on = easy.active; el.querySelectorAll<HTMLElement>('[data-key]').forEach((k) => k.classList.toggle('on', on.includes(k.dataset.key as SimpleKey))); };
  for (const k of el.querySelectorAll<HTMLElement>('[data-key]')) {
    k.addEventListener('pointerdown', (e) => { e.preventDefault(); try { k.setPointerCapture(e.pointerId); } catch { /* 合成事件沒有可捕捉的指標 */ } from.set(e.pointerId, at(e)); easy.down(e.pointerId, k.dataset.key as SimpleKey); paint(); });
    k.addEventListener('pointermove', (e) => { const o = from.get(e.pointerId); if (o) { const q = at(e); easy.move(e.pointerId, q[0] - o[0], q[1] - o[1]); } });
    k.addEventListener('pointerup', (e) => { if (from.delete(e.pointerId)) { easy.end(e.pointerId); k.classList.remove('on'); } });
    for (const n of ['pointercancel', 'lostpointercapture'] as const) k.addEventListener(n, (e) => { if (from.delete(e.pointerId)) { easy.cancel(e.pointerId); k.classList.remove('on'); } });
    k.addEventListener('contextmenu', (e) => e.preventDefault());
  }
}
export const releaseTouch = (): void => { tracker?.clear(); home(); easy.clear(); root?.querySelectorAll('.pad-easy .on').forEach((k) => k.classList.remove('on')); };
const KEYS: readonly SimpleKey[] = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6'];
/** 簡易模式的按鍵名稱；KENJI 與 index.html 的預設相同 */
const EASY: Partial<Record<CharId, Partial<Record<SimpleKey, readonly [string, string]>>>> = {
  kenji: { S1: ['蒼雷彈', 'S1'], S2: ['昇擊', 'S2'], S3: ['旋踢', 'S3'], S4: ['雷掌', '按住'], CH: ['凝聚', '按住'] },
  rin: { S1: ['紫月彈', 'S1'], S2: ['連環腿', 'S2'], S3: ['旋風腿', 'S3'], S4: ['昇月踢', 'S4'], CH: ['月影步', '點按'] },
  rex: { S1: ['火焰彈', 'S1'], S2: ['昇擊拳', 'S2'], S3: ['旋風踢', 'S3'], S4: ['飛龍踢', 'S4'], S5: ['迅雷踢', 'S5'], CH: ['疾走', '點按'] },
  luna: { S1: ['旋踢', 'S1'], S2: ['升龍踢', 'S2'], S3: ['突拳', 'S3'], S4: ['俯衝', '空中'], S5: ['空襲', 'S5'], CH: ['集中', '按住'] },
  diego: { S1: ['突拳', '先蓄後'], S2: ['腹拳', '先蓄後'], S3: ['上勾拳', '先蓄下'], S4: ['閃拳', 'S4'], S5: ['迴旋拳', '按住'], CH: ['鬥氣', '按住'] },
  nagi: { S1: ['裂海斬', 'S1'], S2: ['昇月斬', 'S2'], S3: ['破浪斬', 'S3'], S4: ['裂地斬', 'S4'], S5: ['虛嵐', '假動作'], S6: ['逆潮返', '反射'], CH: ['怒濤', '按住'] },
  akane: { S1: ['疾突', 'S1'], S2: ['昇斬', 'S2'], S3: ['召喚', '朱羽'], S4: ['旋羽返', '反射'], S5: ['翔空', '飛行'], CH: ['共鳴', '按住'] },
  ganzo: { S1: ['狂輪', 'S1'], S2: ['震落', '空中'], S3: ['吐息', 'S3'], S4: ['分身', 'S4'], S5: ['重摔', '指令投'], S6: ['破城鎚', 'S6'], CH: ['爆氣', '按住'] },
  victor: { S1: ['裂空波', '先蓄後'], S2: ['翻月踢', '先蓄下'], S3: ['刃盾', 'S3'], CH: ['超載', '按住'] },
};
/** 簡易面板各鍵的行為：送出拳或腳、是否按住、是否為雙鍵蓄力 */
export function padStyle(char: CharId): PadStyle {
  const arts = CHARS[char].arts ?? [], wind = CHARS[char].wind, duo = arts.find((a) => a.duo)?.duo, of = (k: SimpleKey): ArtDef | undefined => arts.find((a) => a.shortcut === Btn[k as 'S1']);
  return { kicks: KEYS.filter((k) => of(k)?.key === 'K'), holds: KEYS.filter((k) => { const id = of(k)?.ground.M; return !!id && !!moveOf(char, id).charge; }), ...(duo && { left: duo.reduce((n, b) => n | Btn[b], 0) }), ...(wind && { pair: { key: 'S5' as const, mask: wind.keys.reduce((n, b) => n | Btn[b], 0) } }) };
}
/** 依 P1 角色與玩家偏好切換右側面板；左側搖桿位置不變 */
export function setPanel(panel: Panel, char: CharId): void {
  releaseTouch(); const arts = CHARS[char].arts ?? [], of = (k: SimpleKey): ArtDef | undefined => arts.find((a) => a.shortcut === Btn[k as 'S1']);
  // 招式鍵送出拳或腳、是否按住，都由招式資料決定
  if (arts.length) easy.style = padStyle(char);
  const names = EASY[char]; if (names) root?.querySelectorAll<HTMLElement>('.pad-easy [data-key]').forEach((e) => { const n = names[e.dataset.key as SimpleKey]; if (n) { e.firstChild!.textContent = n[0]; e.querySelector('small')!.textContent = n[1]; } });
  // 第五招的按鍵只有用得到的角色才顯示，其他角色的排列不變
  const six = !!of('S6'), five = !six && !!of('S5') || !!CHARS[char].wind, pad = root?.querySelector<HTMLElement>('.pad-easy'); pad?.classList.toggle('five', five); pad?.classList.toggle('six', six); const k5 = pad?.querySelector<HTMLElement>('[data-key="S5"]'); if (k5) k5.hidden = !five && !six; const k6 = pad?.querySelector<HTMLElement>('[data-key="S6"]'); if (k6) k6.hidden = !six;
  // 十字音爆波只能由融合產生，沒有單鍵；保留空位，其他按鍵不移動
  const k4 = pad?.querySelector<HTMLElement>('[data-key="S4"]'); if (k4) k4.style.visibility = arts.length > 0 && !of('S4') ? 'hidden' : '';
  input.simple = panel === 'simple' ? easy : null;
  for (const [cls, on] of [['.pad-atk', panel === 'four'], ['.pad-six', panel === 'classic'], ['.pad-easy', panel === 'simple']] as const) { const e = root?.querySelector<HTMLElement>(cls); if (e) e.hidden = !on; }
  document.body.classList.toggle('wide-pad', panel !== 'four');
}
