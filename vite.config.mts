import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: 'src/renderer',
  base: './',
  plugins: [react()],
  // The app always runs in Electron's own Chromium, so nothing needs rewriting for older browsers.
  build: { target: 'chrome140', outDir: '../../dist/renderer', emptyOutDir: true },
  worker: { format: 'es' },
  test: { root: '.', include: ['test/**/*.test.ts'] },
});
