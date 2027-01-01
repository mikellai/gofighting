import { KENJI } from './kenji';
import { DIEGO } from './diego';
import { LUNA } from './luna';
import { REX } from './rex';
import { RIN } from './rin';
import { VICTOR } from './victor';
import { TIDE } from './tide';
import { MAX_HP } from './constants';
import type { CancelRule, CharDef, CharId, MoveDef } from '../core/types';

type N = readonly [startup: number, active: number, recovery: number, damage: number, reach: number, hit: number, block: number];
/** 普通技共用數值表：起手／有效／收招、傷害、距離、命中／防禦硬直 */
export const NORMAL_TABLE = {
  LP: [4, 3, 8, 35, 51, 13, 8],
  HP: [8, 4, 15, 80, 67, 20, 12],
  LK: [5, 3, 10, 40, 57, 14, 9],
  HK: [10, 4, 18, 95, 77, 22, 13],
} as const satisfies Record<string, N>;

/** 順序即選角畫面的排列（桌機六欄兩列，手機三欄四列） */
export const CHARS: Record<CharId, CharDef> = { rex: REX, kenji: KENJI, rin: RIN, victor: VICTOR, luna: LUNA, diego: DIEGO, ...TIDE };
export { DIEGO, KENJI, REX, RIN, VICTOR };
export const CHAR_IDS = Object.keys(CHARS) as CharId[];
export const moveOf = (c: CharId, id: string): MoveDef => {
  // 被反射的飛行物仍帶著原本發射者的招式
  const own = (d: CharDef | undefined): MoveDef | undefined => d && (d.moves[id] ?? d.moves[d.alias?.[id] ?? '']);
  const m = own(CHARS[c]) ?? own(CHARS[id.split('_')[0] as CharId]);
  if (!m) throw new Error(`未知招式 ${c}/${id}`);
  return m;
};
export const maxHp = (c: CharId): number => CHARS[c].hp ?? MAX_HP;
export const totalTicks = (m: MoveDef): number => m.startup + m.active + m.recovery;

/** 可取消規則（只在命中後的取消窗有效）。 */
export const CANCELS: Record<string, CancelRule> = {
  '5LP': { normals: ['5HP'], specials: false },
  '5HP': { normals: [], specials: true },
};
export const cancelsOf = (c: CharId): Record<string, CancelRule> => CHARS[c].cancels ?? CANCELS;
