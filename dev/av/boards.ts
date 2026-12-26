// Read two independently produced candidate files per row. Open the public
// stills in Chrome for local review only. No third-party pixels are archived.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, extname } from 'node:path';
import { hash } from '../mountain/site';
import { randomInt } from 'node:crypto';

interface Pair {
  refs: [number, number];
  samples: [string, string];
}
export async function boards(output: string, rows: Pair[]) {
  const refs: string[] = JSON.parse(readFileSync('dev/av/references.json', 'utf8'));
  const inputs = rows.map(({ refs: sources, samples }) => {
    const files = samples.map((path) => {
      const bytes = readFileSync(path);
      return {
        hash: hash(bytes),
        data:
          'data:image/' +
          (extname(path) === '.png' ? 'png' : 'jpeg') +
          ';base64,' +
          bytes.toString('base64'),
      };
    });
    assert(files[0]!.hash !== files[1]!.hash, 'Identical pair');
    return { sources, files, first: randomInt(2) };
  });
  mkdirSync(dirname(output), { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: rows.length * 364 } });
    const css = `body{margin:0;background:#11161a;color:white;font:15px monospace}
      section{height:363px;border-bottom:1px solid #55646b;display:grid;grid-template-columns:320px 1fr 1fr;align-items:center}
      img{display:block;object-fit:contain;width:100%;height:178px}
      figure{margin:0 4px;text-align:center}figure img{height:325px}`;
    for (const flip of [0, 1]) {
      const html = inputs.map(({ sources, files, first }) => {
        const image = (src: string) => '<img src="' + src + '">';
        const ref = sources.map((s) => image(refs[s]!)).join('');
        return (
          '<section><aside>' +
          ref +
          '</aside>' +
          ['X', 'Y']
            .map(
              (label, i) => '<figure>' + label + image(files[i ^ flip ^ first]!.data) + '</figure>',
            )
            .join('') +
          '</section>'
        );
      });
      await page.setContent('<style>' + css + '</style>' + html.join(''));
      assert(
        await page.evaluate(() => Array.from(document.images).every((im) => im.naturalWidth > 0)),
      );
      await page.screenshot({ path: output + flip + '.jpg', quality: 95 });
    }
    writeFileSync(
      output + '.json',
      JSON.stringify(
        inputs.map(({ sources, files, first }) => ({
          refs: sources,
          xy: [first, 1 - first],
          yx: [1 - first, first],
          hashes: files.map((file) => file.hash),
        })),
        null,
        2,
      ) + '\n',
    );
  } finally {
    await browser.close();
  }
}

if (import.meta.url === new URL('file://' + process.argv[1]).href) {
  const [output, ...pairs] = process.argv.slice(2);
  assert(output && pairs.length && pairs.length % 4 === 0);
  const rows: Pair[] = [];
  for (let i = 0; i < pairs.length; i += 4)
    rows.push({
      refs: [Number(pairs[i]), Number(pairs[i + 1])],
      samples: [pairs[i + 2]!, pairs[i + 3]!],
    });
  await boards(output, rows);
}
