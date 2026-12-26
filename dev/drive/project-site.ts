import { createServer } from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { previousId, productId } from '../../src/shared/storage-keys';

const mime: Record<string, string> = {
  '.js': 'text/javascript',
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.css': 'text/css',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.webp': 'image/webp',
  '.ogg': 'audio/ogg',
  '.jpg': 'image/jpeg',
  '.wasm': 'application/wasm',
};

// Serve just the extracted production files at both project paths on one
// origin. A missing asset must give a 404, never the HTML fallback.
export async function projectSite() {
  const root = resolve(process.env.DRIVE_BUILD_DIR ?? 'dist');
  const files = new Map<string, Buffer>();
  for (const f of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!f.isFile()) continue;
    const p = join(f.parentPath, f.name);
    files.set(relative(root, p), readFileSync(p));
  }
  const remote = process.env.DRIVE_URL;
  if (remote) return { files, urls: [new URL(remote).href], close: () => {} };
  const names = [previousId, productId] as string[];
  const site = createServer((req, res) => {
    const [, base, ...rest] = new URL(req.url!, 'http://127.0.0.1').pathname.split('/');
    const path = rest.join('/') || 'index.html';
    const file = files.get(path);
    if (!names.includes(base!) || !file) {
      res.writeHead(404).end();
      return;
    }
    res.setHeader('Content-Type', mime[extname(path)] ?? 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-store');
    res.end(file);
  });
  await new Promise<void>((resolve, reject) => {
    site.on('error', reject);
    site.listen(0, '127.0.0.1', resolve);
  });
  const address = site.address();
  if (!address || typeof address === 'string') throw Error('Expected an HTTP port');
  const urls = names.map((name) => 'http://127.0.0.1:' + address.port + '/' + name + '/');
  return { files, urls, close: () => site.close() };
}
