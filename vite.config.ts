import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { resolve } from 'node:path';

// Keep catalog and synopsis cache versions independent. Individual story years
// carry their own immutable hashes so one edited year does not invalidate others.
function archiveDataVersions(): {
  catalogVersion: string;
  peopleIndexVersion: string;
  synopsisVersion: string;
  synopsisYearVersions: Record<string, string>;
} {
  try {
    const path = resolve(process.cwd(), 'public/data/build-info.json');
    const info = JSON.parse(readFileSync(path, 'utf8')) as {
      catalogVersion?: unknown;
      peopleIndexVersion?: unknown;
      synopsisVersion?: unknown;
      synopsisVersions?: unknown;
      dataVersion?: unknown;
    };
    const catalogVersion = typeof info.catalogVersion === 'string' &&
      /^[a-f0-9]{20}$/.test(info.catalogVersion)
      ? info.catalogVersion
      : typeof info.dataVersion === 'string' && /^[a-f0-9]{20}$/.test(info.dataVersion)
        ? info.dataVersion : '';
    const peopleIndexVersion = typeof info.peopleIndexVersion === 'string' &&
      /^[a-f0-9]{20}$/.test(info.peopleIndexVersion) ? info.peopleIndexVersion : catalogVersion;
    const synopsisVersion = typeof info.synopsisVersion === 'string' &&
      /^[a-f0-9]{20}$/.test(info.synopsisVersion) ? info.synopsisVersion : '';
    const synopsisYearVersions = info.synopsisVersions && typeof info.synopsisVersions === 'object'
      ? Object.fromEntries(Object.entries(info.synopsisVersions)
        .filter(([year, hash]) => /^\d{4}$/.test(year) && typeof hash === 'string' &&
          /^[a-f0-9]{16}$/.test(hash))) as Record<string, string>
      : {};
    if (catalogVersion && synopsisVersion && Object.keys(synopsisYearVersions).length) {
      return { catalogVersion, peopleIndexVersion, synopsisVersion, synopsisYearVersions };
    }
  } catch {
    // Vite dev mode may run before the generated data manifest exists.
  }
  const fallback = process.env.VITE_BUILD_VERSION || 'dev';
  return { catalogVersion: fallback, peopleIndexVersion: fallback, synopsisVersion: fallback, synopsisYearVersions: {} };
}

const dataVersions = archiveDataVersions();

export default defineConfig({
  base: '/cinema-archive/',
  plugins: [svelte()],
  define: {
    'import.meta.env.VITE_CATALOG_VERSION': JSON.stringify(dataVersions.catalogVersion),
    'import.meta.env.VITE_PEOPLE_INDEX_VERSION': JSON.stringify(dataVersions.peopleIndexVersion),
    'import.meta.env.VITE_SYNOPSIS_VERSION': JSON.stringify(dataVersions.synopsisVersion),
    'import.meta.env.VITE_SYNOPSIS_YEAR_VERSIONS': JSON.stringify(dataVersions.synopsisYearVersions)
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
