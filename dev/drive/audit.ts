import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';

const dir = process.argv[2] ?? 'docs/data/drive/52a';
const samples = new Set<string>();
for (const name of readdirSync(dir).filter((f) => f.endsWith('-60.json.gz'))) {
  const raw = JSON.parse(gunzipSync(readFileSync(join(dir, name))).toString());
  const frames: number[] = raw.samples;
  const { summary } = raw;
  const dt: number[] = [];
  let total = 0,
    calls = 0,
    last = 0;
  assert(frames.length === summary.frames * 3 && frames.every(Number.isFinite));
  for (let i = 0; i < frames.length; i += 3) {
    const d = frames[i]!,
      tick = frames[i + 1]!,
      n = frames[i + 2]!;
    assert(d > 0 && Number.isInteger(tick) && tick >= last && (i === 0 || tick - last <= 6));
    assert(Number.isInteger(n) && n > 0 && n <= 100);
    last = tick;
    calls = Math.max(calls, n);
    total += d;
    dt.push(d);
  }
  dt.sort((a, b) => a - b);
  const at = (q: number) => +dt[Math.ceil(dt.length * q) - 1]!.toFixed(3);
  assert(total >= 60000 - 1e-6 && Math.abs(total - summary.elapsed) < 1e-6);
  if (summary.route === 'title') {
    assert.equal(summary.ticks, 0);
    assert.equal(last, 0);
  } else
    assert(
      summary.ticks >= 7200 &&
        last - frames[1]! <= summary.ticks &&
        last - frames[1]! >= summary.ticks - 6,
    );
  assert(summary.ticks <= total * 0.12 + 1.01);
  assert.deepEqual([at(0.95), at(0.99), calls], [summary.p95, summary.p99, summary.peak]);
  assert(at(0.95) <= 17 && at(0.99) <= 33.4);
  const key = summary.route + '-' + (summary.backend === 'WebGPU' ? 'gpu' : 'gl');
  assert(['WebGPU', 'WebGPU→WebGL2'].includes(summary.backend));
  assert(!samples.has(key));
  samples.add(key);
  console.log(key, summary.frames, at(0.95), at(0.99), calls);
}
const routes = process.argv.length > 3 ? process.argv.slice(3) : ['mountain', 'gp'];
assert.deepEqual(samples, new Set(routes.flatMap((route) => [route + '-gpu', route + '-gl'])));
