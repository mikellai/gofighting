import type { StageId } from '../services/stages.mjs';
export type FxQuality = 'high' | 'low' | 'off';
/** t 為秒；x、y、w、h 是整張底圖的實際繪製矩形 */
export function drawWeather(c: CanvasRenderingContext2D, id: StageId, t: number, x?: number, y?: number, w?: number, h?: number, o?: { quality?: FxQuality; layer?: 'back' | 'front'; intensity?: number }): void;
