import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// A classic script, so the page also works when opened straight from disk.
export default defineConfig({
  root: import.meta.dirname, plugins: [react()], define: { 'process.env.NODE_ENV': '"production"' },
  build: { outDir: 'out', lib: { entry: 'main.jsx', formats: ['iife'], name: 'Mockup', fileName: () => 'mockup.js', cssFileName: 'mockup' } },
});
