import { CHAR_IDS } from '../data/moves';
import type { CharId } from '../core/types';

/** VS CPU 闖關進度：對手順序在開始時隨機排定，不含自己也不重複，十一人全勝即通關。 */
export interface Ladder { me: CharId; order: CharId[]; stage: number; continues: number }
export const CONTINUE_SECONDS = 10;

export function newLadder(me: CharId, random: () => number = Math.random): Ladder {
  const order = CHAR_IDS.filter((c) => c !== me);
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  return { me, order, stage: 0, continues: 0 };
}
export const foeOf = (l: Ladder): CharId => l.order[l.stage];
export const isLast = (l: Ladder): boolean => l.stage >= l.order.length - 1;
