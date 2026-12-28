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
  }, {
    // The popup appears once everything its page asks for is there, so its styles are in the page itself.
    name: 'styles-in-page',
    enforce: 'post',
    generateBundle(_, bundle) {
      const page = bundle['popup.html'];
      page.source = page.source.replace(/<link rel="stylesheet"[^>]*href="\.\/([^"]+)"[^>]*>/, (_, name) => {
        const css = bundle[name].source;
        delete bundle[name];
        return `<style>${css}</style>`;
      });
      // The panel at the side is the same page, told apart by a class so that its first drawing is already right.
      this.emitFile({ type: 'asset', fileName: 'panel.html', source: page.source.replace('<html ', '<html class="panel" ') });
    },
  }],
  build: {
    modulePreload: { polyfill: false },
    rollupOptions: {
      input: { popup: 'popup.html', background: 'src/background.js' },
      output: { entryFileNames: '[name].js', chunkFileNames: '[name].js', assetFileNames: '[name][extname]' },
    },
  },
});
