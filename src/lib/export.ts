import { Zip, ZipPassThrough, strToU8 } from 'fflate';
import type { CatalogRecord } from './types';
import { deliveryUrl, posterSet, safeImageUrl } from './posters';

export interface ExportProgress {
  completed: number;
  total: number;
  downloaded: number;
  missing: number;
  currentTitle: string;
}

interface ManifestRow {
  uid: string;
  kind: string;
  year: number;
  rank: number | string;
  title: string;
  premiere_date: string;
  imdb_id: string;
  imdb_rating: string | number;
  imdb_votes: string;
  genres: string;
  catalog_scope: string;
  source_url: string;
  poster_file: string;
  poster_source: string;
  status: 'downloaded' | 'missing';
}

const MIME_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/gif': 'gif'
};

function slug(value: string): string {
  return value.normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'poster';
}

function csv(rows: Array<Array<string | number>>): Uint8Array {
  const source = rows.map(row =>
    row.map(value => '"' + String(value ?? '').replace(/"/g, '""') + '"').join(',')
  ).join('\r\n');
  return strToU8('\uFEFF' + source);
}

async function readPoster(record: CatalogRecord): Promise<{ data: Uint8Array; extension: string; source: string }> {
  const source = safeImageUrl(record.poster?.u) ? record.poster!.u!
    : safeImageUrl(record.poster_url) ? record.poster_url : '';
  const fallback = safeImageUrl(record.poster?.f) ? record.poster!.f! : source;
  const variants = [
    posterSet(record)?.src,
    source ? deliveryUrl(source, 'card') : '',
    source,
    fallback && fallback !== source ? deliveryUrl(fallback, 'card') : '',
    fallback
  ];
  const candidates = [...new Set(variants.filter((value): value is string => !!value && safeImageUrl(value)))];

  for (const url of candidates) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(url, {
        method: 'GET',
        mode: 'cors',
        credentials: 'omit',
        cache: 'force-cache',
        signal: controller.signal
      });
      if (!response.ok || !safeImageUrl(response.url || url)) continue;
      const mime = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      const extension = MIME_EXTENSIONS[mime];
      if (!extension) continue;
      const length = Number(response.headers.get('content-length') || 0);
      if (length > 8 * 1024 * 1024) continue;
      const buffer = await response.arrayBuffer();
      if (buffer.byteLength < 1000 || buffer.byteLength > 8 * 1024 * 1024) continue;
      return { data: new Uint8Array(buffer), extension, source: url };
    } catch {
      // Try the original CDN URL and the higher-resolution fallback.
    } finally {
      window.clearTimeout(timer);
    }
  }
  throw new Error('Poster unavailable');
}

export async function createPosterArchive(
  records: CatalogRecord[],
  onProgress: (progress: ExportProgress) => void
): Promise<Blob> {
  const zipChunks: Uint8Array[] = [];
  let rejectZip!: (error: Error) => void;
  let resolveZip!: (blob: Blob) => void;

  const finished = new Promise<Blob>((resolve, reject) => {
    resolveZip = resolve;
    rejectZip = reject;
  });

  const archive = new Zip((error, chunk, final) => {
    if (error) {
      rejectZip(error);
      return;
    }
    // Keep one owned copy of each emitted chunk; avoid the second full-buffer
    // ArrayBuffer copy that previously doubled the ZIP assembly peak memory.
    if (chunk?.byteLength) zipChunks.push(chunk.slice());
    if (final) {
      resolveZip(new Blob(zipChunks as unknown as BlobPart[], { type: 'application/zip' }));
    }
  });

  const headers = [
    'uid','kind','year','rank','title','premiere_date','imdb_id',
    'imdb_rating','imdb_votes','genres','catalog_scope','source_url',
    'poster_file','poster_source','status'
  ];
  const manifest: ManifestRow[] = [];
  let next = 0;
  let downloaded = 0;
  let missing = 0;
  let stopped = false;

  const addFile = (name: string, bytes: Uint8Array) => {
    const entry = new ZipPassThrough(name);
    archive.add(entry);
    entry.push(bytes, true);
  };

  const worker = async () => {
    while (!stopped) {
      const index = next++;
      if (index >= records.length) return;
      const record = records[index];
      const row: ManifestRow = {
        uid: record.uid,
        kind: record.kind,
        year: record.year,
        rank: record.rank ?? '',
        title: record.title,
        premiere_date: record.premiere_date || '',
        imdb_id: record.imdb_id || record.poster?.id || '',
        imdb_rating: record.imdb_rating ?? '',
        imdb_votes: record.imdb_votes || '',
        genres: record.genres || '',
        catalog_scope: record.catalog_scope || (record.netflix ? 'Netflix' : 'Main archive'),
        source_url: record.imdb_id ? `https://www.imdb.com/title/${record.imdb_id}/` : '',
        poster_file: '',
        poster_source: '',
        status: 'missing'
      };

      try {
        const result = await readPoster(record);
        const folder = record.kind === 'movie' ? 'Movies' : 'Series';
        const posterFile = `${folder}/${record.year}/${String(record.rank ?? index + 1).padStart(3, '0')}_${slug(record.title)}.${result.extension}`;
        addFile(posterFile, result.data);
        row.poster_file = posterFile;
        row.poster_source = result.source;
        row.status = 'downloaded';
        downloaded++;
      } catch {
        missing++;
      }

      manifest.push(row);
      onProgress({
        completed: index + 1,
        total: records.length,
        downloaded,
        missing,
        currentTitle: record.title
      });
    }
  };

  try {
    await Promise.all(Array.from({ length: Math.min(4, records.length) }, () => worker()));
    addFile('MANIFEST.csv', csv([headers, ...manifest.map(row => headers.map(key => row[key as keyof ManifestRow] ?? ''))]));
    addFile('MANIFEST.json', strToU8(JSON.stringify(manifest, null, 2)));
    addFile('MISSING.csv', csv([
      headers,
      ...manifest.filter(row => row.status !== 'downloaded')
        .map(row => headers.map(key => row[key as keyof ManifestRow] ?? ''))
    ]));
    archive.end();
    return await finished;
  } catch (error) {
    stopped = true;
    rejectZip(error instanceof Error ? error : new Error('ZIP export failed'));
    throw error;
  }
}
