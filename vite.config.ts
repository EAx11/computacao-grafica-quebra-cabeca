import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  resolve: {
    alias: {
      '@mediapipe/hands': fileURLToPath(new URL('./src/vision/semMediapipe.ts', import.meta.url)),
    },
  },
  build: {
    chunkSizeWarningLimit: 20000,
  },
});
