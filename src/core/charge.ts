import * as C from '../data/constants';
import type { ArtDef, ChargeKind, ChargeState, FighterState, HistEntry } from './types';

/**
 * 方向蓄力：招式資料宣告 charge 的角色才有這份狀態，每位玩家各自一份。
 * 每個邏輯步由角色相對方向累積；渲染幀率與暫停都不影響。左下同時累積後、下、左下三種。
 */
const HOLD: Readonly<Record<ChargeKind, readonly number[]>> = { back: [1, 4, 7], down: [1, 2, 3], diag: [1] };
const KINDS: readonly ChargeKind[] = ['back', 'down', 'diag'];
/** 超必殺的後續方向（不含最初蓄力的方向） */
const rest = (a: ArtDef): readonly number[] => a.motion.slice(1);

export const newCharge = (): ChargeState => ({ n: { back: 0, down: 0, diag: 0 }, away: { back: 0, down: 0, diag: 0 }, used: { back: false, down: false, diag: false }, seq: {}, short: false, fuseT: 0, base: 0 });
/** 該種蓄力最低的門檻；沒達到就離開視同中斷 */
const least = (arts: readonly ArtDef[], k: ChargeKind): number => Math.min(...arts.flatMap((a) => (a.charge?.kind === k ? [a.charge.ticks] : [])));

export function trackCharge(f: FighterState, dir: number, arts: readonly ArtDef[]): void {
  const c = f.sonic; if (!c) return;
  for (const k of KINDS) {
    if (HOLD[k].includes(dir)) {
      // 已經鎖進超必殺快照的蓄力不能重複使用，按回原方向時重新起算
      c.n[k] = c.away[k] > 0 && c.used[k] ? 1 : Math.min(999, c.n[k] + 1); c.away[k] = 0; c.used[k] = false;
    } else if (c.n[k] > 0 && (c.n[k] < least(arts, k) || ++c.away[k] > C.CHARGE_KEEP)) drop(c, k);
  }
  for (const a of arts) {
    if (!a.super || !a.charge) continue;
    const path = rest(a), q = c.seq[a.id];
    if (q) {
      if (++q.t > C.CHARGE_CHAIN) delete c.seq[a.id];
      else if (q.i < path.length && dir === path[q.i]) q.i++;
      // 停在同一方向、回中立或經過指令容許的過渡方向都不算錯序
      else if (dir !== 5 && dir !== path[q.i - 1] && !a.charge.via?.includes(dir)) delete c.seq[a.id];
    } else if (dir === path[0] && ready(c, a.charge.kind, a.charge.ticks) && !c.used[a.charge.kind]) { c.seq[a.id] = { i: 1, t: 0 }; c.used[a.charge.kind] = true; }
  }
}
function drop(c: ChargeState, k: ChargeKind): void { c.n[k] = 0; c.away[k] = 0; c.used[k] = false; }
const ready = (c: ChargeState, k: ChargeKind, ticks: number): boolean => c.n[k] >= ticks && c.away[k] <= C.CHARGE_KEEP;

/** 目前的蓄力是否足以發動；電腦與介面共用同一套判定 */
export const charged = (f: FighterState, a: ArtDef): boolean => !a.charge || (!!f.sonic && ready(f.sonic, a.charge.kind, a.charge.ticks));

/** 按下攻擊鍵的這一步，指令是否完成。quick 為觸控捷徑：只省略收尾方向，仍須蓄滿 */
export function chargeMatches(f: FighterState, a: ArtDef, quick: boolean): boolean {
  const c = f.sonic!, q = a.charge!;
  if (quick) return ready(c, q.kind, q.ticks);
  if (a.super) return c.seq[a.id]?.i === a.motion.length - 1;
  return ready(c, q.kind, q.ticks) && c.away[q.kind] > 0 && (q.end ?? rest(a)).includes(finalDir(f.hist));
}
/** 最後放入、且還在時限內的方向 */
function finalDir(hist: readonly HistEntry[]): number {
  for (let i = hist.length - 1, n = 0; i >= 0 && n <= C.LAST_DIR_WINDOW; i--, n++) if (hist[i].dir !== 5) return hist[i].dir;
  return 5;
}
/** 指令成立就用掉這次的蓄力與衍生的快照；左下同時算在後與下裡，所以用掉任一種時左下也歸零；左下超必殺則三種都用掉 */
export function spend(f: FighterState, a: ArtDef): void {
  const c = f.sonic; if (!c || !a.charge) return;
  for (const k of a.charge.kind === 'diag' ? KINDS : [a.charge.kind, 'diag'] as const) drop(c, k);
  c.seq = {};
}
/** 換邊：水平與左下的蓄力失效，往下的仍可保留 */
export function turnCharge(f: FighterState): void { const c = f.sonic; if (!c) return; drop(c, 'back'); drop(c, 'diag'); c.seq = {}; }
