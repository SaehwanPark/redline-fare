// Rebuild the review boards locally. Public reference stills remain in the
// browser. Only the local candidates' hashes and frame numbers are archived.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { hash } from '../mountain/site';
import { archive, clips, frames, read, type Clip } from './scenes';

const references: string[] = JSON.parse(readFileSync('dev/av/references.json', 'utf8'));
const marks = {
  city: [7972, 8174, 8, 6],
  gp: [2430, 2581, 7, 4],
  north: [6915, 6986, 0, 3],
  south: [525, 686, 0, 2],
  down: [622, 781, 1, 5],
  up: [2137, 2294, 0, 9],
  practice: [61, 387, 8, 6],
} as const;
const root = process.env.DRIVE_VIEWS_DIR ?? 'artifacts/av/boards';
const stage = process.argv[2] ?? '';
assert(stage === 'design' || stage === 'implementation' || stage === 'integration');
const batch = clips.filter((c) =>
  process.argv.includes('--holdout')
    ? c.id === 'up'
    : c.id !== 'up' && (stage !== 'integration' || ['south', 'down', 'practice'].includes(c.id)),
);
const latency: Partial<Record<Clip['id'], [number, number]>> = {
  south: [525, 528],
  down: [781, 786],
  up: [2294, 2298],
  practice: [387, 390],
};
const plans = {
  indications: (f: number, g: number) => [f - 2, f, g, g + 1, g + 3],
  neighbors: (f: number) => [f - 4, f - 2, f, f + 2, f + 4],
  representative: (f: number) => [f],
  sequence: () => [0, 59, 119, 179, 239],
  events: (f: number, g: number) => [
    Math.max(0, f - 24),
    f,
    Math.floor((f + g) / 2),
    g,
    Math.min(frames - 1, g + 22),
  ],
  interval: () => [0, 60, 120, 180, 239],
};
function render(c: Clip, method: keyof typeof plans) {
  const { id, start } = c;
  const [first, last] = stage === 'integration' ? (latency[id] ?? marks[id]) : marks[id];
  const indices = plans[method](
    Math.floor((first - start - 1) / 2),
    Math.floor((last - start - 1) / 2),
  );
  const dir = join(root, stage, method);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, id + '.jpg');
  const filters = [
    'select=' + indices.map((i) => 'eq(n\\,' + i + ')').join('+'),
    ...(stage !== 'integration'
      ? ['drawbox=0:0:345:175:#111722:t=fill']
      : id === 'up' || id === 'down'
        ? ['drawbox=28:70:285:31:#111722:t=fill']
        : id === 'practice'
          ? ['drawbox=0:0:345:88:#111722:t=fill']
          : []),
    'drawbox=0:715:250:185:#111722:t=fill',
    'drawbox=680:578:80:90:#111722:t=fill',
    'scale=400:250:flags=lanczos',
    'tile=' + indices.length + 'x1',
  ];
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-i',
    join(archive, id + '.mp4'),
    '-vf',
    filters.join(','),
    '-frames:v',
    '1',
    '-q:v',
    '2',
    file,
  ]);
  const bytes = readFileSync(file);
  return { indices, hash: hash(bytes), src: 'data:image/jpeg;base64,' + bytes.toString('base64') };
}
const pair =
  stage === 'integration'
    ? (['indications', 'neighbors'] as const)
    : stage === 'design'
      ? (['representative', 'sequence'] as const)
      : (['events', 'interval'] as const);
const candidates = pair.map((method) => batch.map((c) => render(c, method)));
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1550, height: 310 * batch.length } });
  const order = batch.map(
    (c) =>
      parseInt(
        hash(read(archive + '/' + c.id + '.json')).slice(stage.length, stage.length + 2),
        16,
      ) % 2,
  );
  const record: {
    id: string;
    reverse: number;
    left: number;
    order: string[];
    samples: number[][];
  }[] = [];
  for (const reverse of [0, 1]) {
    const rows = batch.map((c, i) => {
      const left = order[i]! ^ reverse;
      const a = candidates[left]![i]!,
        b = candidates[1 - left]![i]!;
      const [, , u, f] = marks[c.id];
      record.push({
        id: c.id,
        reverse,
        left,
        order: [a.hash, b.hash],
        samples: [a.indices, b.indices],
      });
      return (
        '<section><div><img src="' +
        references[u] +
        '"><img src="' +
        references[f] +
        '"></div><article><span>X</span><img src="' +
        a.src +
        '"></article><article><span>Y</span><img src="' +
        b.src +
        '"></article></section>'
      );
    });
    await page.setContent(
      '<style>body{margin:0;background:#121619;color:white;font:14px monospace}section{height:309px;display:grid;grid-template-columns:300px 1fr;border-bottom:1px solid #888}div{grid-row:span 2}div img{display:block;width:296px;height:152px;object-fit:contain}article{display:flex;gap:8px;align-items:center;justify-content:center}article img{height:150px;max-width:1200px;object-fit:contain}</style>' +
        rows.join(''),
    );
    assert(await page.evaluate(() => Array.from(document.images).every((i) => i.naturalWidth > 0)));
    await page.screenshot({
      path: join(root, stage + (batch.length === 1 ? '-reserve' : '') + reverse + '.jpg'),
      quality: 95,
    });
  }
  writeFileSync(
    join(root, stage + (batch.length === 1 ? '-reserve' : '') + '.json'),
    JSON.stringify(record, null, 2) + '\n',
  );
} finally {
  await browser.close();
}
