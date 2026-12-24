import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { iconSet } from './build/icons.js';

// Two entries: the popup page and the background service worker.
export default defineConfig({
  base: './',
  plugins: [react(), {
    name: 'icons',
    resolveId: (id) => (id === 'virtual:icons' ? '\0all/icons' : undefined),
    load: (id) => (id === '\0all/icons' ? `export default JSON.parse(${JSON.stringify(JSON.stringify(iconSet()))})` : undefined),
  }],
  build: {
    modulePreload: { polyfill: false },
    rollupOptions: {
      input: { popup: 'popup.html', background: 'src/background.js' },
      output: { entryFileNames: '[name].js', chunkFileNames: '[name].js', assetFileNames: '[name][extname]' },
    },
  },
});
