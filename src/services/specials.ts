import type { FighterManifest, Pal, SpecialsManifest } from './assets';

export const pages = (m: FighterManifest, p: Pal): string[] => ([] as string[]).concat(m.textures[p]);

/** 把必殺圖集、專屬摔技圖、六鍵招式圖與連打受擊圖接在基本圖集後面，各成一頁；兩者解析度不同，倍率分開記錄。 */
export function mergeSpecials(m: FighterManifest, s: SpecialsManifest): FighterManifest {
  const page = pages(m, 'p1').length, off = m.rects.length, sheets = [s, ...(s.throws ? [s.throws] : []), ...(s.arts ? [s.arts] : []), ...(s.hits ? [s.hits] : [])];
  const add = (p: Pal): string[] => [...pages(m, p), ...sheets.map((q) => `specials/${q.textures[p]}`)];
  const anims = Object.fromEntries(Object.entries(s.anims).map(([n, a]) => [n, {
    ...a, frames: a.frames.map(({ base, ...f }) => ({ ...f, f: base ? m.anims[base].frames[0].f : f.f + off })),
  }]));
  // 只有部分圖頁逐格記倍率；其餘填入整頁倍率
  const each = (q: { scale?: number; scales?: number[]; rects: readonly unknown[] }): number[] => q.scales ?? q.rects.map(() => 1 / (q.scale ?? 1)), scales = sheets.some((q) => q.scales) ? [m, ...sheets].flatMap(each) : m.scales;
  return {
    ...m, ...(scales ? { scales } : {}), textures: { p1: add('p1'), p2: add('p2') }, pageScale: Object.fromEntries(sheets.map((q, i) => [page + i, q.scale])), anims: { ...m.anims, ...anims },
    rects: [...m.rects, ...sheets.flatMap((q, i) => q.rects.map(([x, y, w, h]) => [x, y, w, h, page + i] as [number, number, number, number, number]))], pivots: [...m.pivots, ...sheets.flatMap((q) => q.pivots)],
  };
}
