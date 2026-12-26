import { storageIds } from '../src/shared/storage-keys.ts';
import { mkdirSync, readFileSync, renameSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';
import type { Plugin } from 'vite';
import manifest from '../assets-manifest.json' with { type: 'json' };
import project from '../package.json' with { type: 'json' };

const runtime = Object.keys(project.dependencies).map((id) => 'node_modules/' + id + '/');

// pnpm resolves dependencies into node_modules/.pnpm/<store-id>/node_modules/<pkg>/...
function dependencyPath(file: string): string {
  const pnpm = /^node_modules\/\.pnpm\/[^/]+\/(node_modules\/.+)$/.exec(file);
  return pnpm?.[1] ?? file;
}

// Inspect module IDs before minification can obscure a test bridge. Browser
// probes deliberately build into temporary folders outside the shipping dist.
export function shippingModule(id: string, root: string): boolean {
  if (id === '\0vite/modulepreload-polyfill.js') return true;
  if (id === '\0vite/preload-helper.js') return true;
  const file = relative(root, id).split(sep).join('/');
  if (file === 'index.html' || file === 'assets-manifest.json') return true;
  if (file.startsWith('src/')) return !file.startsWith('src/debug/');
  const pkgFile = dependencyPath(file);
  return runtime.some(
    (name) => pkgFile.startsWith(name) && !pkgFile.slice(name.length).includes('node_modules/'),
  );
}

export function shipping(): Plugin {
  let root: string;
  return {
    name: 'drive-lets-drive-distribution',
    transformIndexHtml(html) {
      return html.replace("['__STORAGE_IDS__']", JSON.stringify(storageIds));
    },
    configResolved(config) {
      root = config.root;
    },
    generateBundle(options, bundle) {
      if (resolve(options.dir ?? '') !== resolve(root, 'dist')) return;
      let modules = 0;
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk') continue;
        for (const id of Object.keys(chunk.modules)) {
          if (!shippingModule(id, root)) this.error('Unexpected shipping module: ' + id);
          modules++;
        }
      }
      if (!modules) this.error('No application modules to audit');
      this.info('Checked ' + modules + ' production module IDs');
    },
    // The packager needs Vite's actual static and lazy dependency graph.
    // Keep source paths in the build workspace and out of the public site.
    writeBundle(options, bundle) {
      const dir = resolve(root, 'dist');
      if (resolve(options.dir ?? '') !== dir || !bundle['.vite/manifest.json']) return;
      mkdirSync(resolve(root, 'artifacts'), { recursive: true });
      renameSync(
        resolve(dir, '.vite/manifest.json'),
        resolve(root, 'artifacts/vite-manifest.json'),
      );
    },
    // pnpm run dev has no staged dist. Offer the same notice and map URLs
    // directly from the registered files without exposing arbitrary paths.
    configureServer(server) {
      const files = new Map<string, string>();
      for (const { notice } of manifest.software)
        files.set('/' + notice, notice.replace(/^licenses\//, 'node_modules/'));
      for (const asset of manifest.assets) {
        if (asset.download) files.set('/' + asset.download, asset.path);
      }
      server.middlewares.use((req, res, next) => {
        const original = files.get(req.url ?? '');
        if (!original) return next();
        res.setHeader(
          'Content-Type',
          original.endsWith('.json') ? 'application/json' : 'text/plain; charset=utf-8',
        );
        res.end(readFileSync(resolve(root, original)));
      });
    },
  };
}
