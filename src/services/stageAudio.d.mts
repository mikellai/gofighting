import type { StageId } from './stages.mjs';
export const ids: readonly StageId[];
export interface StageAudio {
  unlock(): Promise<void>;
  /** 換場景：載入後交叉淡化約 0.55 秒；相同場景延續播放 */
  change(id: StageId): Promise<void>;
  /** 0～1 */
  volume(music: number, ambience: number): void;
  /** t 為 drawWeather 使用的同一個秒數；煙火綻放的瞬間播放爆炸聲 */
  tick(t: number, showFireworks?: boolean): void;
  pause(): void;
  resume(): Promise<void>;
  stop(): void;
  dispose(): Promise<void> | undefined;
}
export function stageAudio(o?: { base?: URL | string; context?: AudioContext; output?: AudioNode; onError?: (e: unknown) => void }): StageAudio;
