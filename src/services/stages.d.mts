export type StageId = 'harbor' | 'arena1' | 'arena2' | 'arena3' | 'arena4' | 'arena5';
export interface Stage { id: StageId; name: string; file: string; width: number; height: number }
export const stages: readonly Stage[];
/** start：同一個 key 永遠得到同一場景；每六場洗牌一次，跨批也不連續重複 */
export function createRotation(random?: () => number): { start(key: string | number): Stage; current(): Stage | null };
