import { rename } from 'node:fs/promises';
import { resolve } from 'node:path';

const source = resolve('dist/vite-entry.html');
const destination = resolve('dist/index.html');

try {
  await rename(source, destination);
  process.stdout.write('Production HTML finalized as dist/index.html\n');
} catch (error) {
  throw new Error('Vite did not emit dist/vite-entry.html; refusing to publish an incomplete site.', { cause: error });
}
