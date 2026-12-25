import { assetUrl } from '../services/url';
import type { CharId } from '../core/types';
import { CHAR_IDS } from '../data/moves';

/** 主視覺原圖（1672×941），直接以原檔顯示，不經縮小或像素化。 */
export const HARBOR = 'title/harbor_duo.png';
export const portraitUrl = (id: CharId): string => assetUrl(`portraits/${id}.webp`);
export const faceUrl = (id: CharId): string => assetUrl(`portraits/face_${id}.webp`);
/** 對戰 HUD 頭像 */
export const hudFaceUrl = (id: CharId): string => assetUrl(`portraits/hud_${id}.webp`);
/** 立繪原圖只有 RIN 面向左，其餘面向右。 */
export const facesLeft = (id: CharId): boolean => id === 'rin';

/** 立繪與頭像在進標題後於背景預載，避免第一次進選角時才下載。 */
const warm: HTMLImageElement[] = [];
function preloadPortraits(): void {
  for (const u of CHAR_IDS.flatMap((c) => [portraitUrl(c), faceUrl(c), hudFaceUrl(c)])) { const i = new Image(); i.src = u; void i.decode().catch(() => undefined); warm.push(i); }
}

/** 預先載入主視覺與標題字型；失敗時以底色與系統字替代，遊戲仍可進入。 */
export async function loadUiArt(): Promise<void> {
  const img = document.createElement('img');
  img.className = 'harbor'; img.alt = ''; img.draggable = false; img.src = assetUrl(HARBOR);
  document.getElementById('bg')!.replaceChildren(img);
  const font = new FontFace('GoFighting', `url(${assetUrl('ui/gofighting.woff')})`);
  await Promise.all([
    img.decode().catch(() => img.remove()),
    font.load().then((f) => { document.fonts.add(f); }).catch(() => undefined),
  ]);
  preloadPortraits();
}
/** title：完整清晰；menu：壓暗作為選單底圖；off：戰鬥中隱藏。 */
export function setBackdrop(mode: 'title' | 'menu' | 'off'): void { document.getElementById('bg')!.className = mode; }
