import { defineConfig } from 'vite';
import { isAbsolute } from 'node:path';

const privatePanel = process.env.EASYOPEN_PRIVATE_JELLYFIN_PANEL;
if (privatePanel && !isAbsolute(privatePanel)) throw new Error('Commercial panel path must be absolute');

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  base: './',
  build: { outDir: 'dist' },
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: privatePanel ? [{ find: /^\.\/jellyfin-plus-panel$/, replacement: privatePanel }] : [],
  },
});
