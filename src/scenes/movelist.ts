import { cancelsOf, CHARS, moveOf, totalTicks } from '../data/moves';
import { rules as THROW, throws } from '../core/grapple.mjs';
import { effectiveButton, isSix } from '../core/arts';
import { ATTACK_BUTTONS, type AttackButton, type CharId, type MoveDef } from '../core/types';

const ARROW: Record<number, string> = { 1: '↙', 2: '↓', 3: '↘', 4: '←', 6: '→' };
export interface MoveRow { name: string; input: string; cmd: string; ticks: string; damage: string; note: string }
const damage = (m: MoveDef): string => {
  if (m.hold) return `${Math.round(m.hits[0].damage * m.hold.min)}～${Math.round(m.hits[0].damage * m.hold.full)}`;
  if (m.parry || m.reflect) return '—';
  if (m.hits.length < 2) return String(m.hits[0]?.damage ?? 0);
  return m.hits.every((h) => h.damage === m.hits[0].damage) ? `${m.hits[0].damage}×${m.hits.length}` : m.hits.map((h) => h.damage).join('+').replace(/\b(\d+)\+\1\b/g, '$1×2');
};

/** 必殺與超必殺；由招式資料直接產生，與戰鬥判定保持一致。 */
export function specialRows(id: CharId): MoveRow[] {
  const c = CHARS[id];
  return [...c.specials, ...c.supers].map((s) => {
    const m = moveOf(id, s.move);
    return { name: m.name, input: `${s.motion.map((d) => ARROW[d]).join('')} + ${s.button}`, cmd: m.command, ticks: `${m.startup}／${m.active}／${m.recovery}`, damage: damage(m), note: m.note };
  });
}
/** 角色專屬摔技說明；招名與數值取自 core/grapple.mjs */
export const throwName = (id: CharId): string => throws[id].name;
export const throwHint = (id: CharId): string => `摔技 ${throwName(id)}：LP＋LK 前摔，後方＋LP＋LK 背摔換邊，傷害 ${THROW.damage}，可跳躍閃避。被抓後 ${THROW.tech} 步內 LP＋LK 拆摔`;
/** 普通技：每列一個攻擊鍵，依序為站姿、蹲姿、空中的傷害與特性 */
export function normalRows(id: CharId): { button: AttackButton; cells: string[] }[] {
  const n = CHARS[id].normals;
  // 四鍵角色只列四鍵；六鍵角色六鍵全列
  return ATTACK_BUTTONS.filter((b) => n.stand[b]).map((button) => ({
    button, cells: ([n.stand, n.crouch, n.air]).map((x) => { const m = moveOf(id, x[button]!); return `${damage(m)}　${totalTicks(m)} 步${m.note ? `　${m.note}` : ''}`; }),
  }));
}
export const aliasNote = (id: CharId): string => (isSix(id) ? '' : '四鍵角色：MP 等同 LP、MK 等同 LK');
/** 訓練輸入紀錄：四鍵角色按中拳、中腳時標出實際送出的鍵 */
export const buttonLog = (id: CharId, b: AttackButton): string => { const e = effectiveButton(id, b); return e === b ? b : `${b}→${e}`; };

export interface ArtRow { name: string; input: string; cost: string; damage: string; note: string }
const sum = (id: CharId, m: string): number => moveOf(id, m).hits.reduce((n, h) => n + h.damage, 0);
/** 六鍵角色的指令技：輕中重與 EX 的傷害、能量與特性 */
export function artRows(id: CharId): ArtRow[] {
  return (CHARS[id].arts ?? []).map((a) => {
    const g = a.ground, m = moveOf(id, g.M!), pk = a.key === 'P' ? '拳' : '腳', motion = a.motion.includes(5) ? '↓↓' : a.motion.map((d) => ARROW[d]).join('');
    const dmg = (v: 'L' | 'M' | 'H' | 'EX'): number => sum(id, g[v]!);
    if (m.focus) return { name: m.name, input: `${motion} + ${pk}（按住 ${(m.focus / 60).toFixed(1)} 秒）`, cost: '—', damage: '—', note: '下一招 1.2 倍或免費 EX' };
    if (m.kind === 'super') { const lock = m.lockTo ? moveOf(id, m.lockTo).rush!.damage.reduce((x, y) => x + y, 0) : 0; return { name: m.name, input: `${motion} + ${pk}`, cost: `${m.cost}`, damage: String(sum(id, m.id) + lock), note: m.lockTo ? '近距離突進，第一擊命中才進入連打' : '貫穿全場，六段' }; }
    if (m.charge) return { name: m.name.replace(/（.*/, ''), input: `${motion} + ${pk}（可按住）`, cost: 'EX 50', damage: `${m.charge.strikes.map((x) => sum(id, x)).join('／')}／EX ${dmg('EX')}`, note: '蓄滿破防，後退可取消；EX 彈牆' };
    return { name: m.name.replace(/^[輕中重]/, ''), input: `${motion} + ${pk}`, cost: 'EX 50', damage: `${dmg('L')}／${dmg('M')}／${dmg('H')}／EX ${dmg('EX')}`, note: a.air ? '空中也能使用，每次跳躍一次' : m.projectile ? '強度越高越快；EX 兩段' : moveOf(id, g.EX!).invuln ? '對空；EX 起手無敵' : '' };
  });
}
export const EX_HINT = 'EX：指令加任兩拳（或任兩腳）同時按，消耗 50 能量；能量不足時不會出招';
export const comboHint = (id: CharId): string => {
  const c = cancelsOf(id), next = c['5LP'].normals.map((x) => x.slice(1)).join('、');
  if (isSix(id)) return '連段：LP → MP 或 HP、LK → MK；LP、MP、HP、LK、MK 命中後都能接特殊技或超必殺';
  return c['5LP'].specials ? `連段：站姿 LP → ${next}；站姿 LP、LK、HP → 必殺或超必殺（命中後才能接）` : `連段：站姿 LP → ${next} → 必殺或超必殺（命中後才能接）`;
};
