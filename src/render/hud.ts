import { CHARS, maxHp } from '../data/moves';
import { MAX_METER, VIEW_W, WINS_NEEDED } from '../data/constants';
import type { BirdMode, CharId, FighterState, MatchState } from '../core/types';
import { windLevel } from '../core/wind';
import { hudFaceUrl } from './backdrop';
import type { UiLayer, UiText } from './ui';

interface Side { surge: { on: Element; bar: Element; n: Element } | null; hawk: Element | null; bolt: Element | null; wind: Element | null; charge: { bar: Element; on: Element }[]; hp: Element; lost: Element; bar: Element; pips: Element[]; meter: Element; seg: Element[]; combo: HTMLElement; n: HTMLElement; d: HTMLElement; life: number }

/* 版面座標取自對戰設計稿（1672×941）。只描述左側，右側整組左右翻轉。 */
/** 蓄力條全滿的步數 */
const CHARGED = 60;
/** 雙鍵蓄力條的寬度 */
const WIND_W = 120;
const W = 1672, H = 941, BAR = [170, 744] as const, SEG = [[152, 246], [250, 342], [346, 440]] as const;
/** 頭像框外形與圖片位置；RIN 原圖朝左，座標已是翻轉後的左側座標 */
const NEW_FACE = { pts: '30,14 182,14 148,122 10,122', x: 6, flip: false };
const FACE: Record<CharId, { pts: string; x: number; flip: boolean }> = { nagi: NEW_FACE, akane: NEW_FACE, ganzo: NEW_FACE, sumire: NEW_FACE, hayate: NEW_FACE, nera: NEW_FACE, kenji: NEW_FACE, victor: NEW_FACE, luna: NEW_FACE, diego: NEW_FACE, rex: { pts: '30,14 182,14 148,122 10,122', x: 12, flip: false }, rin: { pts: '12,14 161,14 154,122 40,122', x: 2, flip: true } };
/** 血條填色：尾端為斜邊，外形由 clipPath 收邊 */
const fill = (v: number): string => { const x = BAR[0] + (BAR[1] - BAR[0]) * v; return v <= 0 ? '' : `160,64 ${x + 6},64 ${x - 6},96 160,96`; };
const cell = ([a, b]: readonly [number, number], v = 1): string => { const x = a + (b - a) * v; return v <= 0 ? '' : `${a + 10},892 ${x + 10},892 ${x},913 ${a},913`; };

/** 朱羽的狀態；飛行中另外顯示剩餘秒數 */
const BIRD_LABEL: Readonly<Record<BirdMode, string>> = { idle: '就緒', fly: '出擊', glide: '出擊', dive: '出擊', attack: '出擊', super: '出擊', return: '返航', grab: '攜行', carry: '攜行', stun: '暈眩', land: '返航', perch: '就緒' };
export const birdLabel = (f: FighterState): string => f.flight ? `攜行 ${(f.flight / 60).toFixed(1)}s` : BIRD_LABEL[f.bird!.mode];

/** 高解析 HUD：SVG 向量繪製，與戰鬥畫布解析度無關；只在數值改變時更新。 */
export class Hud {
  private readonly root: UiText; private readonly timer: Element; private readonly sides: Side[];
  private readonly trail: [number, number];
  private key = '';

  constructor(ui: UiLayer, s: MatchState, cpu: boolean) {
    this.trail = [maxHp(s.f[0].char), maxHp(s.f[1].char)];
    const grad = (id: string, ...c: string[]): string => `<linearGradient id="${id}" x2="0" y2="1">${c.map((k, i) => `<stop offset="${i / (c.length - 1)}" stop-color="${k}"/>`).join('')}</linearGradient>`;
    const defs = `<defs>${grad('h0', '#ffd257', '#ffa51e', '#ff7d0c', '#e85f04')}${grad('h1', '#a4fbff', '#3fe6ee', '#12c3d8', '#0a96b4')}${grad('hl', '#ffc08a', '#ff6a30', '#e03a1c')}${grad('hm', '#fff6c8', '#ffd24a', '#ff8a1e')}${grad('hf', '#fff0bd', '#e9b45c', '#a8652e')}${grad('hd', '#1b2148', '#0c1030')}`
      + `<clipPath id="hc"><polygon points="178,67 730,67 745,80 733,94 168,94"/></clipPath>${([0, 1] as const).map((i) => `<clipPath id="hp${i}"><polygon points="${FACE[s.f[i].char].pts}"/></clipPath>`).join('')}</defs>`;
    const side = (i: 0 | 1): string => {
      const f = FACE[s.f[i].char], url = hudFaceUrl(s.f[i].char);
      return `<g class="side s${i}"${i ? ` transform="translate(${W} 0) scale(-1 1)"` : ''}>`
        + '<polygon class="frame" points="172,20 281,20 286,30 283,38 299,60 160,60"/><polygon class="frame" points="156,60 736,60 755,80 736,100 146,100"/>'
        + `<g class="bar" clip-path="url(#hc)"><rect class="track" x="160" y="64" width="600" height="34"/><polygon class="lost"/><polygon class="hp" fill="url(#h${i})"/><rect class="shine" x="160" y="69" width="600" height="3"/></g>`
        + `<g clip-path="url(#hp${i})"><rect x="0" y="10" width="190" height="116" fill="#191a3c"/><image href="${url}" width="172" height="114" ${f.flip ? `transform="translate(${f.x + 172} 12) scale(-1 1)"` : `x="${f.x}" y="12"`}/></g><polygon class="face" points="${f.pts}"/>`
        + `<g class="pips">${Array.from({ length: WINS_NEEDED }, (_, k) => `<circle cx="${321 + k * 33}" cy="38" r="11"/>`).join('')}</g>`
        + `<g class="meter"><polygon class="frame" points="17,918 44,881 157,881 163,886 458,886 440,920"/>${SEG.map((c) => `<polygon class="cell" points="${cell(c)}"/>`).join('')}${SEG.map(() => `<polygon class="seg" fill="url(#h${i})"/>`).join('')}</g></g>`;
    };
    const label = (i: 0 | 1): string => {
      const x = (v: number): number => (i ? W - v : v), a = i ? 'end' : 'start', who = i === 0 ? 'P1' : cpu ? 'CPU' : 'P2';
      return `<g class="label s${i}"><text class="name" x="${x(190)}" y="52" text-anchor="${a}">${CHARS[s.f[i].char].name}</text><text class="who" x="${x(384)}" y="47" text-anchor="${a}">${who}</text>`
        + `<text class="power" x="${x(46)}" y="910" text-anchor="${a}">POWER</text><text class="full" x="${x(474)}" y="914" text-anchor="${a}">MAX</text>`
        + `${s.f[i].char === 'kenji' ? `<g class="bolt" transform="translate(${x(170)} 846)"><polygon points="4,-22 -13,5 -2,5 -7,24 14,-6 2,-6"/><text x="${i ? -24 : 24}" y="9" text-anchor="${a}">雷氣</text></g>` : ''}`
        // VICTOR：超載標記，以及玩家自己的後／下方向蓄力進度
        + `${s.f[i].char === 'victor' ? `<g class="bolt sonic" transform="translate(${x(66)} 846)"><polygon points="0,-22 17,0 0,22 -17,0"/><text x="${i ? -26 : 26}" y="9" text-anchor="${a}">超載</text></g>` : ''}`
        + `${s.f[i].char === 'luna' ? `<g class="bolt lunar" transform="translate(${x(170)} 846)"><path d="M6,-20 A20,20 0 1 0 6,20 A15,15 0 1 1 6,-20 Z"/><text x="${i ? -24 : 24}" y="9" text-anchor="${a}">月影</text></g>` : ''}`
        + `${s.f[i].char === 'diego' ? `<g class="bolt spirit" transform="translate(${x(66)} 846)"><path d="M0,-24 C14,-12 18,-2 12,12 C8,22 -8,22 -12,12 C-16,2 -8,-4 -6,-12 C-2,-8 0,-14 0,-24 Z"/><text x="${i ? -26 : 26}" y="9" text-anchor="${a}">鬥氣</text></g>` : ''}`
        // NAGI 的怒濤、AKANE 的共鳴、GANZO 的爆氣：剩餘秒數與冷卻，不是另一條氣量
        + `${s.f[i].surge !== undefined ? `<g class="surge"><text x="${i ? W - 190 : 190}" y="855" text-anchor="${a}">${s.f[i].bird ? '共鳴' : s.f[i].hammer ? '爆氣' : '怒濤'}</text><rect class="rail" x="${i ? W - 250 - WIND_W : 250}" y="839" width="${WIND_W}" height="15"/><rect class="gain" x="${i ? W - 250 - WIND_W : 250}" y="839" width="0" height="15"/><text class="lv" x="${i ? W - 250 - WIND_W - 8 : 250 + WIND_W + 8}" y="855" text-anchor="${a}"></text></g>` : ''}`
        // AKANE：朱羽目前能不能接令
        + `${s.f[i].bird ? `<g class="surge hawk"><text class="lv" x="${i ? W - 190 : 190}" y="828" text-anchor="${a}"></text></g>` : ''}`
        // DIEGO：極限迴旋拳的雙鍵蓄力，刻度為各等級
        + `${s.f[i].wind && !(i === 1 && cpu) ? (() => { const l = i ? W - 480 - WIND_W : 480; return `<g class="windup"><text x="${l - 6}" y="855" text-anchor="end">HP+HK</text><rect class="rail" x="${l}" y="839" width="${WIND_W}" height="15"/><rect class="gain" x="${l}" y="839" width="0" height="15"/>${[1, 2, 3].map((k) => `<line x1="${l + (WIND_W * k) / 4}" x2="${l + (WIND_W * k) / 4}" y1="839" y2="854"/>`).join('')}<text class="lv" x="${l + WIND_W + 8}" y="855"></text></g>`; })() : ''}`
        + `${s.f[i].sonic && !(i === 1 && cpu) ? `<g class="charge">${['後', '下'].map((t, k) => { const l = i ? W - 190 - k * 130 - 84 : 190 + k * 130; return `<g><text x="${l - 6}" y="855" text-anchor="end">${t}</text><rect class="rail" x="${l}" y="839" width="84" height="15"/><rect class="gain" x="${l}" y="839" width="0" height="15"/></g>`; }).join('')}</g>` : ''}</g>`;
    };
    this.root = ui.box(0, 0, VIEW_W, 270, { cls: 'hud', z: 1, html: `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${defs}${side(0)}${side(1)}${label(0)}${label(1)}`
      + `<polygon class="frame clock" points="754,62 781,20 899,20 926,62 899,104 781,104"/><text class="timer" x="840" y="90" text-anchor="middle">99</text></svg>${'<div class="combo"><b></b><span></span></div>'.repeat(2)}` });
    const el = this.root.el, q = <T extends Element>(e: Element, c: string): T => e.querySelector<T>(c)!;
    el.querySelectorAll('image').forEach((im) => im.addEventListener('error', () => im.remove()));      // 缺圖時只留底色
    this.timer = q(el, '.timer');
    const combos = el.querySelectorAll<HTMLElement>('.combo'), labels = el.querySelectorAll('.label');
    this.sides = [...el.querySelectorAll('.side')].map((e, i) => {
      combos[i].classList.add(`s${i}`);
      const g = labels[i].querySelector('.surge:not(.hawk)');
      return { surge: g && { on: g, bar: g.querySelector('.gain')!, n: g.querySelector('.lv')! }, hawk: labels[i].querySelector('.hawk'), bolt: labels[i].querySelector('.bolt'), wind: labels[i].querySelector('.windup'), charge: [...labels[i].querySelectorAll('.charge > g')].map((g) => ({ on: g, bar: g.querySelector('.gain')! })), hp: q(e, '.hp'), lost: q(e, '.lost'), bar: q(e, '.bar'), pips: [...e.querySelectorAll('.pips circle')], meter: labels[i], seg: [...e.querySelectorAll('.seg')], combo: combos[i], n: q<HTMLElement>(combos[i], 'b'), d: q<HTMLElement>(combos[i], 'span'), life: 0 };
    });
  }
  comboHit(attacker: 0 | 1, hits: number, damage: number): void {
    if (hits < 2) return;
    const c = this.sides[attacker];
    c.n.textContent = `${hits} HITS`; c.d.textContent = `傷害 ${damage}`; c.life = 9999; c.combo.style.opacity = '1';
    c.n.style.animation = 'none'; void c.n.offsetWidth; c.n.style.animation = '';
  }
  comboEnd(attacker: 0 | 1): void { const c = this.sides[attacker]; if (c.life > 0) c.life = 50; }
  tick(s: MatchState): void {
    s.f.forEach((f, i) => {
      if (this.trail[i] < f.hp) this.trail[i] = f.hp;
      else if (f.comboHits === 0 && this.trail[i] > f.hp) this.trail[i] = Math.max(f.hp, this.trail[i] - 9);
      const c = this.sides[i];
      if (c.life > 0 && c.life < 9999) { c.life--; c.combo.style.opacity = String(Math.min(1, c.life / 20)); }
    });
  }
  draw(s: MatchState): void {
    const t = s.cfg.training ? '--' : String(Math.ceil(s.timer / 60)).padStart(2, '0'), hurry = !s.cfg.training && s.timer <= 600 && s.phase === 'fight';
    const key = `${t}${hurry}|${s.f.map((f) => `${f.hp},${f.meter},${f.boost}${f.sonic ? `,${Math.min(CHARGED, f.sonic.n.back)},${Math.min(CHARGED, f.sonic.n.down)}` : ''}${f.wind ? `,${f.wind.n}` : ''}${f.surge !== undefined ? `,${f.surge},${f.surgeCool}` : ''}${f.bird ? `,${f.bird.mode},${f.flight ?? 0}` : ''}`).join('|')}|${this.trail.join()}|${s.wins.join()}`;
    if (key === this.key) return;
    this.key = key;
    this.timer.textContent = t; this.timer.classList.toggle('hurry', hurry);
    s.f.forEach((f, i) => {
      const e = this.sides[i];
      const top = maxHp(f.char); e.hp.setAttribute('points', fill(f.hp / top)); e.lost.setAttribute('points', fill(this.trail[i] / top)); e.bar.classList.toggle('low', f.hp <= top * 0.25);
      e.pips.forEach((p, k) => p.classList.toggle('on', s.wins[i] > k));
      e.seg.forEach((g, k) => { const v = Math.max(0, Math.min(1, f.meter / 100 - k)); g.setAttribute('points', cell(SEG[k], v)); g.classList.toggle('part', v < 1); g.classList.toggle('max', f.meter >= MAX_METER); });
      e.meter.classList.toggle('max', f.meter >= MAX_METER); e.bolt?.classList.toggle('on', f.boost);
      const U = CHARS[f.char].surge;
      if (U && e.surge) { const on = f.surge ?? 0, cool = f.surgeCool ?? 0; e.surge.bar.setAttribute('width', String(Math.round(WIND_W * (on ? on / U.ticks : cool ? 1 - cool / U.cool : 1)))); e.surge.n.textContent = on || cool ? `${on ? '' : '冷卻 '}${((on || cool) / 60).toFixed(1)}s` : '可用'; e.surge.on.classList.toggle('on', on > 0); e.surge.on.classList.toggle('cool', !on && cool > 0); }
      if (f.bird && e.hawk) { const ok = f.bird.mode === 'idle'; e.hawk.querySelector('.lv')!.textContent = `朱羽 ${birdLabel(f)}`; e.hawk.classList.toggle('on', ok); e.hawk.classList.toggle('cool', !ok); }
      const top4 = CHARS[f.char].wind?.levels;
      if (f.wind && e.wind && top4) { const lv = windLevel(f), max = top4[top4.length - 1]; e.wind.querySelector('.gain')!.setAttribute('width', String(Math.round(WIND_W * Math.min(1, f.wind.n / max)))); e.wind.querySelector('.lv')!.textContent = f.wind.n ? `${(Math.min(f.wind.n, max) / 60).toFixed(1)}s${lv ? ` Lv.${lv}` : ''}` : ''; e.wind.classList.toggle('on', lv > 0); e.wind.classList.toggle('max', lv === top4.length); }
      // 前 45 步為特殊技，滿 60 步可用超必殺
      if (f.sonic) [f.sonic.n.back, f.sonic.n.down].forEach((n, k) => { const c = e.charge[k]; if (!c) return; c.bar.setAttribute('width', String(Math.round((84 * Math.min(CHARGED, n)) / CHARGED))); c.on.classList.toggle('on', n >= 45); c.on.classList.toggle('max', n >= CHARGED); });
    });
  }
}
