import type { SynopsisEntry } from './types';

const base = import.meta.env.BASE_URL;
const version = encodeURIComponent(import.meta.env.VITE_BUILD_VERSION || 'dev');
const inMemory = new Map<number, Promise<Record<string, SynopsisEntry>>>();
let indexJob: Promise<Record<string, string>> | null = null;

function loadSynopsisIndex(): Promise<Record<string, string>> {
  if (!indexJob) {
    indexJob = (async () => {
      const response = await fetch(`${base}data/synopsis-index.json?v=${version}`, { cache: 'default' });
      if (!response.ok) throw new Error('تعذر تحميل فهرس القصص');
      const index = await response.json() as { files?: Record<string, string> };
      return index.files || {};
    })().catch(error => {
      indexJob = null;
      throw error;
    });
  }
  return indexJob;
}

export async function loadSynopsisYear(year: number): Promise<Record<string, SynopsisEntry>> {
  const current = inMemory.get(year);
  if (current) return current;
  const job = (async () => {
    const files = await loadSynopsisIndex();
    const file = files[String(year)];
    if (!file) return {};
    const response = await fetch(`${base}data/${file}?v=${version}`, { cache: 'default' });
    if (!response.ok) throw new Error('القصة غير متاحة حاليًا');
    const payload = await response.json() as { records?: Record<string, SynopsisEntry> };
    return payload.records || {};
  })();
  inMemory.set(year, job);
  job.catch(() => inMemory.delete(year));
  return job;
}

export function verifiedStory(entry: SynopsisEntry | undefined): string {
  const plot = entry?.plot;
  if (!plot || plot.verified !== true || plot.spoilerFree !== true || typeof plot.text !== 'string') return '';
  if (plot.text.trim().length < 80) return '';
  return plot.text.trim();
}
