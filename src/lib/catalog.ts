import type { CatalogMode, CatalogPayload, CatalogRecord } from './types';
import { safeImageUrl } from './posters';

const base = import.meta.env.BASE_URL;
const version = encodeURIComponent(import.meta.env.VITE_CATALOG_VERSION || 'dev');

export interface CatalogBootSectionSnapshot {
  total: number;
  totalBeforeYear: number;
  yearCounts: Record<string, number>;
  ids: string[];
}

export interface CatalogBootSnapshot {
  total: number;
  records: CatalogRecord[];
  modes: Record<CatalogMode, CatalogBootSectionSnapshot>;
}

/**
 * Read the complete archive snapshot embedded in index.html.
 * Every section and its sorted IDs are present before Svelte mounts, so navigation
 * never waits for another section-specific catalog fetch or worker filter pass.
 */
export function readInitialBootSnapshot(): CatalogBootSnapshot | null {
  if (typeof document === 'undefined' || typeof window === 'undefined') return null;
  try {
    const element = document.getElementById('cinema-boot-data');
    if (!element?.textContent) return null;
    const payload = JSON.parse(element.textContent) as {
      schemaVersion?: number;
      dataVersion?: string;
      total?: number;
      records?: CatalogRecord[];
      modes?: Record<CatalogMode, CatalogBootSectionSnapshot>;
    };
    const requiredModes: CatalogMode[] = [
      'series', 'movie', 'netflix-series', 'netflix-movie',
      'popularity-series', 'popularity-movie', 'other-movies'
    ];
    const records = payload.records;
    if (payload.schemaVersion !== 2 || payload.dataVersion !== version ||
        !Array.isArray(records) || records.length < 1200 ||
        payload.total !== records.length || !payload.modes) return null;
    const recordByUid = new Map<string, CatalogRecord>();
    for (const record of records) {
      if (!record || typeof record.uid !== 'string' || !record.uid ||
          recordByUid.has(record.uid) || !record.title ||
          !Number.isInteger(Number(record.year)) ||
          !requiredModes.includes(record.catalogSection as CatalogMode)) return null;

      // Keep the old poster cache migration working without downloading catalog.json.
      if (!safeImageUrl(record.poster?.u) && !safeImageUrl(record.poster_url)) {
        try {
          const raw = window.localStorage.getItem('cat-s1-p22:' + record.uid);
          if (!raw) return null;
          const saved = JSON.parse(raw) as {
            u?: unknown; f?: unknown; src?: unknown; id?: unknown; t?: unknown
          } | null;
          const savedAt = Number(saved?.t || 0);
          if (!safeImageUrl(saved?.u) || !Number.isFinite(savedAt) ||
              savedAt <= 0 || Date.now() < savedAt) return null;
          record.poster = {
            ...(record.poster || {}),
            u: saved.u,
            ...(safeImageUrl(saved.f) ? { f: saved.f } : {}),
            ...(typeof saved.src === 'string' ? { src: saved.src } : {}),
            ...(typeof saved.id === 'string' ? { id: saved.id } : {})
          };
        } catch {
          return null;
        }
      }
      if (!safeImageUrl(record.poster?.u) && !safeImageUrl(record.poster_url)) return null;
      recordByUid.set(record.uid, record);
    }
    for (const mode of requiredModes) {
      const section = payload.modes[mode];
      if (!section || !Array.isArray(section.ids) || section.ids.length !== section.total ||
          section.total < 1 || section.totalBeforeYear !== section.total ||
          !section.yearCounts || typeof section.yearCounts !== 'object' ||
          Object.values(section.yearCounts).reduce((sum, count) => sum + Number(count || 0), 0) !== section.total ||
          new Set(section.ids).size !== section.ids.length ||
          section.ids.some(uid => recordByUid.get(uid)?.catalogSection !== mode)) return null;
    }
    return { total: records.length, records, modes: payload.modes };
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
