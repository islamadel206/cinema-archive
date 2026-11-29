import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { resolve } from 'node:path';

// Use a content hash rather than the Git commit SHA. Design/code-only deploys
// can then reuse the exact same 1,273-record catalog and synopsis cache.
function archiveDataVersion(): string {
  try {
    const path = resolve(process.cwd(), 'public/data/build-info.json');
    const info = JSON.parse(readFileSync(path, 'utf8')) as { dataVersion?: unknown };
    if (typeof info.dataVersion === 'string' && /^[a-f0-9]{20}$/.test(info.dataVersion)) {
      return info.dataVersion;
    }
  } catch {
    // Vite dev mode may run before the generated data manifest exists.
  }
  return process.env.VITE_BUILD_VERSION || 'dev';
}

const dataVersion = archiveDataVersion();

export default defineConfig({
  base: '/cinema-archive/',
  plugins: [svelte()],
  define: {
    'import.meta.env.VITE_BUILD_VERSION': JSON.stringify(dataVersion)
  },
  publicDir: 'public',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    assetsInlineLimit: 4096,
    cssCodeSplit: true,
    reportCompressedSize: true,
    rollupOptions: {
      input: resolve(process.cwd(), 'vite-entry.html'),
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/svelte/')) return 'svelte-runtime';
        }
      }
    }
  },
  server: { host: '0.0.0.0', port: 5173, strictPort: true }
});
