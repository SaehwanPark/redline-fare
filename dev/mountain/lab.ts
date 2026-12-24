import { build, preview, createServer, type Plugin } from 'vite';
import { chromium } from 'playwright';
import { resolve } from 'node:path';

function bridge(comparison: boolean, vehicle = false, battle?: 'rival' | 'forest'): Plugin {
  return {
    name: 'mountain-check',
    enforce: 'pre',
    transform(src, id) {
      if (battle === 'forest' && id.endsWith('/src/center-session.ts')) {
        return src.replace(
          '  function setMusicVolume(',
          '  window.forestAudio=audio; function setMusicVolume(',
        );
      }
      if (battle) {
        if (!id.endsWith('/src/mountain-match.tsx')) return;
        const code = src
          .replace(
            /(const session = runCenter\([\s\S]*?)(\{\s*sim,\s*renderer,)/,
            '$1observe(game,$2',
          )
          .replace(/\},\s*\);\s*session\.input/, '})); session.input');
        if (!code.includes('observe(game,')) throw Error('Missing battle probe');
        return "import {observe} from '../dev/mountain/" + battle + "-probe';\n" + code;
      }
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

export async function lab(comparison = false, vehicle = false, battle?: 'rival' | 'forest') {
  const outDir = resolve('artifacts/mountain/lab');
  await build({
    logLevel: 'error',
    build: { outDir },
    plugins: [bridge(comparison, vehicle, battle)],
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
