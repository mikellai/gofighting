import type { FighterManifest, Pal, SpecialsManifest } from './assets';

export const pages = (m: FighterManifest, p: Pal): string[] => ([] as string[]).concat(m.textures[p]);

/** 把必殺圖集接在基本圖集後面，成為多出的一頁。 */
export function mergeSpecials(m: FighterManifest, s: SpecialsManifest): FighterManifest {
  const page = pages(m, 'p1').length, off = m.rects.length;
  const add = (p: Pal): string[] => [...pages(m, p), `specials/${s.textures[p]}`];
  const anims = Object.fromEntries(Object.entries(s.anims).map(([n, a]) => [n, {
    ...a, frames: a.frames.map(({ base, ...f }) => ({ ...f, f: base ? m.anims[base].frames[0].f : f.f + off })),
  }]));
  return {
    ...m, textures: { p1: add('p1'), p2: add('p2') }, pageScale: { [page]: s.scale }, anims: { ...m.anims, ...anims },
    rects: [...m.rects, ...s.rects.map(([x, y, w, h]) => [x, y, w, h, page] as [number, number, number, number, number])], pivots: [...m.pivots, ...s.pivots],
  };
}
