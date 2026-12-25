import { defineConfig } from 'vitest/config';

// base 使用相對路徑，讓 dist 可放在任何子目錄（例如 GitHub Pages 的 /<repo>/）
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 2000, assetsInlineLimit: 0 },
  server: { port: 5173 },
  test: { include: ['tests/unit/**/*.test.ts'] },
});
