import { build, preview, createServer, type Plugin } from 'vite';
import { chromium } from 'playwright';
import { resolve } from 'node:path';

function bridge(comparison: boolean, vehicle = false): Plugin {
  return {
    name: 'mountain-check',
    enforce: 'pre',
    transform(src, id) {
      if (!id.endsWith('/src/mountain-drive.tsx')) return;
      const code = src
        .replace(/(const session = runCenter\([\s\S]*?)(\{\s*sim,\s*renderer,)/, '$1observe(run,$2')
        .replace(/\},\s*\);\s*function recover/, '})); function recover');
      if (!code.includes('observe(run,')) throw Error('Missing probe');
      if (vehicle)
        return "import {inspectCar as observe} from '../dev/mountain/vehicle-probe';\n" + code;
      if (comparison)
        return "import {compare as observe} from '../dev/mountain/comparison';\n" + code;
      return "import {observe} from '../dev/mountain/probe';\n" + code;
    },
  };
}

if (process.argv.includes('--compare')) {
  const server = await createServer({ plugins: [bridge(true)], server: { host: '127.0.0.1' } });
  await server.listen();
  server.printUrls();
}

export async function lab(comparison = false, vehicle = false) {
  const outDir = resolve('artifacts/mountain/lab');
  await build({
    logLevel: 'error',
    build: { outDir },
    plugins: [bridge(comparison, vehicle)],
  });
  const server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 4195 } });
  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  return {
    page,
    errors,
    url: server.resolvedUrls!.local[0]!,
    close: async () => {
      await browser.close();
      await server.close();
    },
  };
}
