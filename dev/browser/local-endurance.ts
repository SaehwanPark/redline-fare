import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { preview } from 'vite';
import { frameMs, installClock, record, saveKey } from './keyboard';

// A local test page for browsers without a Playwright launcher. The test clock
// and reference keys only exist in a response served on a temporary origin.
type Recording = Awaited<ReturnType<typeof record>>;

// Serialized like installClock. Keep this function free of Node imports and closures.
async function replay(
  input: Recording,
  key: string,
  notify: (message: string) => void,
  fast: boolean,
) {
  let fault = false;
  window.addEventListener('error', (e) => {
    fault = true;
    notify('FAIL ' + e.message);
  });
  window.addEventListener('unhandledrejection', (e) => {
    fault = true;
    notify('FAIL ' + String(e.reason));
  });
  try {
    const reload = location.hash === '#reload';
    if (!reload && localStorage.getItem(key) !== null)
      throw Error(
        'Use a fresh private window or restart the test server. Existing save protected.',
      );
    if (!reload) localStorage.setItem(key, JSON.stringify(input.issued));
    const ready = reload ? input.trips.length + '건' : '운행 시작';
    const boot = performance.now();
    while (!document.body?.innerText.includes(ready)) {
      if (fault) return;
      if (performance.now() - boot > 30000) throw Error('Timeout waiting for ' + ready);
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    if (reload) {
      if (localStorage.getItem(key) !== JSON.stringify(input.trips.at(-1)?.progression))
        throw Error('Save mismatch after reload');
      notify('Reload OK');
      return;
    }
    document.querySelector<HTMLButtonElement>('.title-city')?.click();
    document.querySelector<HTMLButtonElement>('.title-drive')!.click();
    const start = performance.now();
    let index = 0;
    for (const { frame, progression } of input.trips) {
      while (index < frame) {
        if (fault) return;
        const wait = fast ? 0 : start + (index + 1) * input.frameMs - performance.now();
        if (wait > 0 || index % 20 === 0)
          await new Promise((resolve) => setTimeout(resolve, Math.max(0, wait)));
        window.replayKeys([input.frames[index++]!]);
        if (index % 200 === 0) notify('Frame ' + index + ' / ' + input.frames.length);
      }
      if (localStorage.getItem(key) !== JSON.stringify(progression))
        throw Error('Save mismatch at frame ' + frame);
      notify(
        'Trip ' + progression.completedCalls + ' · $' + progression.wallet + ' · frame ' + frame,
      );
    }
    const seconds = (performance.now() - start) / 1000;
    if (!fast && seconds < 1800) throw Error('Wall time under 30 minutes');
    notify('Elapsed ' + seconds.toFixed(2) + ' s');
    location.replace('#reload');
    location.reload();
  } catch (error) {
    notify('FAIL ' + String(error));
  }
}

const fast = process.argv.includes('--fast');
const outDir = process.env.DRIVE_BUILD_DIR ?? 'dist';
const html = readFileSync(join(outDir, 'index.html'), 'utf8');
const input = await record(true, 1800);
let gameOrigin = '';
const embed = createServer((_, res) => {
  if (!gameOrigin) {
    res.writeHead(503).end();
    return;
  }
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': "frame-ancestors 'none'",
  });
  res.end(`<!doctype html><meta charset="utf-8"><title>Drive, Let's Drive! · Local replay</title>
<style>body{margin:16px auto;max-width:960px;background:#101827;color:white;font:16px system-ui}iframe{border:0;width:100%;aspect-ratio:16/9}strong{color:#67e8f9}pre{line-height:1.4}</style>
<strong>Drive, Let's Drive! · ${fast ? 'Accelerated' : 'Real-time'} replay</strong> · <span>Starting…</span>
<iframe sandbox="allow-scripts allow-same-origin allow-pointer-lock" allow="gamepad 'none'; autoplay"></iframe>
<pre></pre>
<script>
const frame = document.querySelector('iframe'), statusLine = document.querySelector('span');
const origin = ${JSON.stringify(gameOrigin)};
let failed = false, elapsed = false, count = 0;
addEventListener('message', ({source, origin: from, data}) => {
  if (source !== frame.contentWindow || from !== origin || typeof data !== 'string') return;
  if (data.startsWith('FAIL')) failed = true;
  if (data.startsWith('Trip ')) count++;
  if (data.startsWith('Elapsed ')) elapsed = true;
  if (data.startsWith('Frame ')) {
    if (!failed) statusLine.textContent = data;
    return;
  }
  document.querySelector('pre').textContent += data + '\\n';
  if (failed) statusLine.textContent = 'FAIL';
  else if (data === 'Reload OK' && elapsed && count === ${input.trips.length}) statusLine.textContent = 'PASS';
});
frame.src = origin + '/local-replay.html';
</script>`);
});
await new Promise<void>((resolve, reject) =>
  embed.once('error', reject).listen(0, '127.0.0.1', resolve),
);
const addr = embed.address();
assert(addr && typeof addr === 'object');
const host = 'http://127.0.0.1:' + addr.port;
const data = JSON.stringify(input).replaceAll('<', '\\u003c');
const bootstrap = `<script>(${installClock.toString()})(${frameMs});
(${replay.toString()})(${data}, ${JSON.stringify(saveKey)}, message => parent.postMessage(message, ${JSON.stringify(host)}), ${fast})</script>`;
const game = await preview({
  build: { outDir },
  preview: { host: '127.0.0.1', port: 0 },
  plugins: [
    {
      name: 'local-endurance',
      configurePreviewServer(server) {
        server.middlewares.use('/local-replay.html', (_, res) => {
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store',
            'Content-Security-Policy': 'frame-ancestors ' + host,
          });
          res.end(html.replace('<head>', () => '<head>' + bootstrap));
        });
      },
    },
  ],
});
const url = game.resolvedUrls?.local[0];
assert(url);
gameOrigin = new URL(url).origin;
console.log('Open a fresh private window at ' + host + ' · Ctrl+C to stop');
