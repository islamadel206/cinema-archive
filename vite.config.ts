import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { resolve } from 'node:path';

export default defineConfig({
  base: '/cinema-archive/',
  plugins: [svelte()],
  publicDir: 'public',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    assetsInlineLimit: 4096,
    cssCodeSplit: true,
    reportCompressedSize: true,
    rollupOptions: {
      input: {
        index: resolve(process.cwd(), 'vite-entry.html')
      },
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/svelte/')) return 'svelte-runtime';
        }
      }
    }
  },
  server: { host: '0.0.0.0', port: 5173, strictPort: true }
});
