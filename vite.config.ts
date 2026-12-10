import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { fileURLToPath } from 'node:url';

// GitHub Pages veröffentlicht unter /rechnungen-app/
export default defineConfig({
  base: './',
  plugins: [preact()],
  resolve: {
    alias: { 'tmp-promise': fileURLToPath(new URL('./src/stubs/tmp-promise.ts', import.meta.url)) },
  },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
  optimizeDeps: { exclude: ['libxml2-wasm'] },
});
