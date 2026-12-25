/** 素材路徑一律相對於 Vite base，子路徑部署也能正確載入。 */
export const assetUrl = (p: string): string => `${import.meta.env.BASE_URL}assets/${p}`;
