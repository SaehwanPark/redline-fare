import type { Page } from 'playwright';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import type { Manifest } from './served';

// Only the local files in this frozen game's build may be observed.
export function zipSite(dir: string) {
  const site = join(dir, 'site');
  const assets = join(site, 'assets');
  const entries = readdirSync(assets).filter((f) => /^index-.*\.js$/.test(f));
  assert.equal(entries.length, 1);
  const entry = 'assets/' + entries[0]!;
  const source = readFileSync(join(site, entry), 'utf8');
  const hash = (b: Buffer) => createHash('sha256').update(b).digest('hex');
  const manifest: Manifest = JSON.parse(readFileSync(join(dir, 'candidate.json'), 'utf8'));
  assert.equal(hash(readFileSync(join(dir, 'sample.zip'))), manifest.zip);
  for (const [name, info] of Object.entries(manifest.files))
    assert.equal(hash(readFileSync(join(site, name))), info.sha256, name);

  // DevTools can capture a reference without patching the shipped scripts.
  // Resolve unique method entries only in this verified application module.
  // Disable the probes before running the long part of the tape.
  async function observe(page: Page, url: string, city: boolean, soundtrack = false) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Debugger.enable');
    async function bind(pattern: RegExp, condition: (arg: string) => string) {
      const locations = [...source.matchAll(pattern)];
      assert.equal(locations.length, 1, String(pattern));
      const m = locations[0]!;
      const head = source.slice(0, m.index + m[0].length);
      await cdp.send('Debugger.setBreakpointByUrl', {
        url: new URL(entry, url).href,
        lineNumber: head.split('\n').length - 1,
        columnNumber: head.length - head.lastIndexOf('\n') - 1,
        condition: '(' + condition(m[1] ?? '') + ',false)',
      });
    }
    if (soundtrack) {
      await bind(
        /setMix\([\w$]+\)\{(?=this\.mix\.master=)/g,
        () => 'window.filmAudio=this.constructor',
      );
    }
    if (city) {
      await bind(
        /spawnCall\(([\w$]+)\)\{(?=let [\w$]+=this\.sim\.getSnapshot\(\);return this\.dispatch\.spawnCall)/g,
        (arg) => 'window.zipStart(this,' + arg + ')',
      );
      await bind(/renderFrame\([^)]*\)\{(?=this\.interpPos)/g, () => 'window.zipRenderer=this');
    } else {
      await bind(
        /(?=let\{sim:[\w$]+,renderer:[\w$]+\}=([\w$]+),)/g,
        (arg) => 'window.zipSession=' + arg,
      );
    }
    return async () => {
      await cdp.send('Debugger.disable');
      await cdp.detach();
    };
  }

  return { entry, site, manifest, observe };
}
