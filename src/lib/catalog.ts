import type { CatalogPayload, CatalogRecord } from './types';
import { safeImageUrl } from './posters';

const base = import.meta.env.BASE_URL;
const version = encodeURIComponent(import.meta.env.VITE_CATALOG_VERSION || 'dev');

export interface CatalogBootSnapshot {
  total: number;
  yearCounts: Record<string, number>;
  records: CatalogRecord[];
}

/**
 * Read the complete default-section snapshot embedded in index.html.
 * It paints the full initial series grid immediately; the full catalog still
 * loads in parallel for every other section, search, and cross-section feature.
 * Deep links and persisted watched filters bypass it so their exact result set
 * is always produced by the authoritative search worker.
 */
export function readInitialBootSnapshot(): CatalogBootSnapshot | null {
  if (typeof document === 'undefined' || typeof window === 'undefined') return null;
  if (window.location.hash.length > 1) return null;

  try {
    if (localStorage.getItem('cinema-archive-hide-watched-v1') === '1' ||
        localStorage.getItem('cinema-archive-only-watched-v1') === '1') {
      return null;
    }
  } catch {
    // Keep the boot path available when storage access is restricted.
  }

  const element = document.getElementById('cinema-boot-data');
  if (!element?.textContent) return null;

  try {
    const payload = JSON.parse(element.textContent) as {
      schemaVersion?: number;
      dataVersion?: string;
      modes?: Record<string, CatalogBootSnapshot | undefined>;
    };
    const snapshot = payload.schemaVersion === 1 && payload.dataVersion === version
      ? payload.modes?.series
      : null;
    if (!snapshot || !Array.isArray(snapshot.records) || snapshot.records.length < 10 ||
        !Number.isFinite(snapshot.total) || snapshot.total < 100 ||
        !snapshot.yearCounts || typeof snapshot.yearCounts !== 'object') {
      return null;
    }
    if (snapshot.records.some(record =>
      !record || record.catalogSection !== 'series' || !record.uid ||
      !record.title || (!safeImageUrl(record.poster?.u) && !safeImageUrl(record.poster_url))
    )) return null;
    return snapshot;
  } catch {
    return null;
  }
}

export async function loadCatalog(): Promise<CatalogRecord[]> {
  const response = await fetch(`${base}data/catalog.json?v=${version}`, {
    cache: 'default',
    credentials: 'same-origin'
  });
  if (!response.ok) throw new Error(`تعذر تحميل كتالوج المكتبة (${response.status})`);
  const payload = await response.json() as CatalogPayload;
  if (payload.schemaVersion !== 1 || !Array.isArray(payload.records) || payload.records.length < 100) {
    throw new Error('ملف الكتالوج غير صالح أو غير مكتمل');
  }
  // Old versions stored poster fallbacks under one localStorage key per record.
  // Only inspect entries for records that still lack a usable poster; scanning and
  // parsing every saved key on every page load was unnecessary main-thread work.
  try {
    const prefix = 'cat-s1-p22:';
    for (const record of payload.records) {
      if (safeImageUrl(record.poster?.u) || safeImageUrl(record.poster_url)) continue;
      const raw = localStorage.getItem(prefix + record.uid);
      if (!raw) continue;
      try {
        const saved = JSON.parse(raw) as {
          u?: unknown; f?: unknown; src?: unknown; id?: unknown; t?: unknown
        } | null;
        const savedAt = Number(saved?.t || 0);
        if (!safeImageUrl(saved?.u) || !Number.isFinite(savedAt) ||
            savedAt <= 0 || Date.now() < savedAt) continue;
        record.poster = {
          ...(record.poster || {}),
          u: saved.u,
          ...(safeImageUrl(saved.f) ? { f: saved.f } : {}),
          ...(typeof saved.src === 'string' ? { src: saved.src } : {}),
          ...(typeof saved.id === 'string' ? { id: saved.id } : {})
        };
      } catch {
        // Ignore one damaged legacy poster entry without affecting the catalog.
      }
    }
  } catch {
    // localStorage may be unavailable in private or restricted browsing modes.
  }

  return payload.records;
}

export function restoreArray(key: string): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(value)
      ? [...new Set(value.filter((item): item is string => typeof item === 'string'))]
      : [];
  } catch {
    return [];
  }
}

export function saveArray(key: string, values: string[]): boolean {
  try {
    localStorage.setItem(key, JSON.stringify([...new Set(values)]));
    return true;
  } catch {
    // Private browsing and quota failures must never break the archive UI.
    return false;
  }
}
