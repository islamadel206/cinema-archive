import type { CatalogPayload, CatalogRecord } from './types';
import { safeImageUrl } from './posters';

const base = import.meta.env.BASE_URL;
const version = encodeURIComponent(import.meta.env.VITE_BUILD_VERSION || 'dev');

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
  // Reuse poster URLs already resolved by the previous archive version.
  // Successful legacy entries had no expiry; keep them unless the URL is invalid.
  try {
    const prefix = 'cat-s1-p22:';
    const legacy = new Map<string, { u: string; f?: string; src?: string; id?: string }>();
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(prefix)) continue;
      try {
        const entry = JSON.parse(localStorage.getItem(key) || 'null') as {
          u?: unknown; f?: unknown; src?: unknown; id?: unknown; t?: unknown
        } | null;
        const savedAt = Number(entry?.t || 0);
        if (!safeImageUrl(entry?.u) || !Number.isFinite(savedAt) || savedAt <= 0 || Date.now() < savedAt) continue;
        legacy.set(key.slice(prefix.length), {
          u: entry.u,
          ...(safeImageUrl(entry.f) ? { f: entry.f } : {}),
          ...(typeof entry.src === 'string' ? { src: entry.src } : {}),
          ...(typeof entry.id === 'string' ? { id: entry.id } : {})
        });
      } catch {
        // Ignore one damaged poster entry without affecting the rest of the catalog.
      }
    }
    for (const record of payload.records) {
      const saved = legacy.get(record.uid);
      if (!saved) continue;
      const poster = { ...(record.poster || {}) };
      if (!safeImageUrl(poster.u)) poster.u = saved.u;
      if (!safeImageUrl(poster.f) && saved.f) poster.f = saved.f;
      if (!poster.id && saved.id) poster.id = saved.id;
      if (!poster.src && saved.src) poster.src = saved.src;
      record.poster = poster;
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

export function saveArray(key: string, values: string[]): void {
  try {
    localStorage.setItem(key, JSON.stringify([...new Set(values)]));
  } catch {
    // Private browsing and quota failures must never break the archive UI.
  }
}
