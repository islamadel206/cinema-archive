import type { CatalogPayload, CatalogRecord } from './types';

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
