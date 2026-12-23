import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Two entries: the popup page and the background service worker.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    modulePreload: { polyfill: false },
    rollupOptions: {
      input: { popup: 'popup.html', background: 'src/background.js' },
      output: { entryFileNames: '[name].js', chunkFileNames: '[name].js', assetFileNames: '[name][extname]' },
    },
  },
});
