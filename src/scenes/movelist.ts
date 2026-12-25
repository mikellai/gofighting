import { CHARS, CANCELS, moveOf, totalTicks } from '../data/moves';
import type { AttackButton, CharId, MoveDef } from '../core/types';

const ARROW: Record<number, string> = { 1: '↙', 2: '↓', 3: '↘', 4: '←', 6: '→' };
export interface MoveRow { name: string; input: string; cmd: string; ticks: string; damage: string; note: string }
const damage = (m: MoveDef): string => {
  if (m.hits.length < 2) return String(m.hits[0]?.damage ?? 0);
  return m.hits.every((h) => h.damage === m.hits[0].damage) ? `${m.hits[0].damage}×${m.hits.length}` : m.hits.map((h) => h.damage).join('+');
};

/** 必殺與超必殺；由招式資料直接產生，與戰鬥判定保持一致。 */
export function specialRows(id: CharId): MoveRow[] {
  const c = CHARS[id];
  return [...c.specials, ...c.supers].map((s) => {
    const m = moveOf(id, s.move);
    return { name: m.name, input: `${s.motion.map((d) => ARROW[d]).join('')} + ${s.button}`, cmd: m.command, ticks: `${m.startup}／${m.active}／${m.recovery}`, damage: damage(m), note: m.note };
  });
}
/** 普通技：每列一個攻擊鍵，依序為站姿、蹲姿、空中的傷害與特性 */
export function normalRows(id: CharId): { button: AttackButton; cells: string[] }[] {
  const n = CHARS[id].normals;
  return (['LP', 'HP', 'LK', 'HK'] as const).map((button) => ({
    button, cells: ([n.stand, n.crouch, n.air]).map((x) => { const m = moveOf(id, x[button]); return `${damage(m)}　${totalTicks(m)} 步${m.note ? `　${m.note}` : ''}`; }),
  }));
}
export const comboHint = (): string => `連段：站姿 LP → ${CANCELS['5LP'].normals.map((x) => x.slice(1)).join('、')} → 必殺或超必殺（命中後才能接）`;
