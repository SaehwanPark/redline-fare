import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import type { Page } from 'playwright';
import { it, expect } from 'vitest';
import { servedFiles } from '../dev/art/served';

function trial(data = Buffer.from('fixture'), fresh = data) {
  const root = 'http://127.0.0.1:4197/';
  const entry = { bytes: data.length, sha256: createHash('sha256').update(data).digest('hex') };
  const manifest = {
    version: 'test',
    zip: 'test',
    revision: 'test',
    files: {
      'index.html': entry,
      'assets/index-game.js': entry,
      'assets/vendor-rapier-engine.js': entry,
      'radio.ogg': entry,
      'licenses/NOTICE.md': entry,
    },
  };
  const bus = Object.assign(new EventEmitter(), {
    request: { get: async () => ({ status: () => 200, body: async () => fresh }) },
  });
  const collect = servedFiles(bus as unknown as Page, root, manifest);
  const send = (path: string, body = data, range = '', type = '') => {
    // Playwright associates each response with its own request, even when
    // a navigation loads the same URL a second time.
    const request = { url: () => new URL(path, root).href };
    return bus.emit('response', {
      request: () => request,
      url: request.url,
      status: () => (range === 'cached' ? 304 : range ? 206 : 200),
      headers: () => ({ 'content-range': range, 'content-type': type }),
      body: async () => body,
    });
  };
  for (const name of Object.keys(manifest.files).slice(0, 3)) send(name);
  return { send, collect, entry };
}

it('checks a media interval and complete file on the game server and leaves the iframe host out', async () => {
  const { send, collect, entry } = trial();
  send('http://127.0.0.1:4919/');
  send('radio.ogg', undefined, 'bytes 1-5/7');
  const { files, ranges } = await collect();
  expect(Object.keys(files)).toHaveLength(4);
  expect(files['radio.ogg']).toBe(entry.sha256);
  expect(ranges).toEqual(['radio.ogg bytes 1-5/7']);
});
it('detects a changed byte even after a correct reload at the same URL', async () => {
  const { send, collect } = trial();
  send('assets/index-game.js', Buffer.from('FixturE'));
  send('assets/index-game.js');
  await expect(collect()).rejects.toThrow(/index-game/);
});
it('rejects partial JavaScript and an out-of-range media response', async () => {
  for (const [path, range] of [
    ['assets/index-game.js', 'bytes 1-5/7'],
    ['radio.ogg', 'bytes 1-7/7'],
  ] as const) {
    const { send, collect } = trial();
    send(path, undefined, range);
    await expect(collect()).rejects.toThrow();
  }
});
it('requires every asset returned by the preview to be in the frozen ZIP', async () => {
  const { send, collect } = trial();
  send('obsolete/file.js');
  await expect(collect()).rejects.toThrow(/unregistered response/);
});

it('only accepts cache reuse after seeing and checking the body on the same origin', async () => {
  const good = trial();
  await Promise.resolve();
  good.send('assets/index-game.js', undefined, 'cached');
  expect((await good.collect()).cached).toEqual(['assets/index-game.js']);
  const bad = trial();
  bad.send('radio.ogg', undefined, 'cached');
  await expect(bad.collect()).rejects.toThrow(/cache without original/);
});

it('requires the original bytes for a charsetless Markdown response expanded by Chrome', async () => {
  const original = Buffer.from('© 2026');
  const expanded = Buffer.from('Â© 2026');
  const name = 'licenses/NOTICE.md';
  const good = trial(original);
  good.send(name, expanded, '', 'text/markdown');
  expect((await good.collect()).files[name]).toBe(good.entry.sha256);

  const changed = trial(original, Buffer.from('© 2025'));
  changed.send(name, Buffer.from('Â© 2025'), '', 'text/markdown');
  await expect(changed.collect()).rejects.toThrow(/NOTICE\.md/);
});

it('rejects other Markdown substitutions even if a later fetch returns the right file', async () => {
  for (const [text, type] of [
    ['Â© 2026', 'text/markdown; charset=utf-8'],
    ['Â© 2025', 'text/markdown'],
  ] as const) {
    const { send, collect } = trial(Buffer.from('© 2026'));
    send('licenses/NOTICE.md', Buffer.from(text), '', type);
    await expect(collect()).rejects.toThrow(/NOTICE\.md/);
  }
});
