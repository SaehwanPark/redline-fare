import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { configurations, instrument, protocol, type Measurement } from './dynamometer';

const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/duel/36';
const plan = configurations();
const workers = Math.min(10, availableParallelism());
const file = (start: number) => join(dir, `limits-${start}.json`);

async function measure(start: number) {
  const first = await instrument(),
    repeat = await instrument();
  const out: Measurement[] = [];
  try {
    for (let i = start; i < plan.length; i += workers) {
      const config = plan[i]!;
      const run = first.measure(config);
      assert.deepEqual(run, repeat.measure(config));
      out.push(run);
      if (out.length % 50 === 0) console.log(start, out.length, run.preset.id, run.mode);
    }
    writeFileSync(file(start), JSON.stringify(out));
  } finally {
    first.dispose();
    repeat.dispose();
  }
}

if (process.argv[2] === '--batch') await measure(Number(process.argv[3]));
else {
  mkdirSync(dir, { recursive: true });
  const parts = Array.from({ length: workers }, (_, i) => i);
  if (process.argv[2] !== '--collect') {
    await Promise.all(
      parts.map(
        (i) =>
          new Promise<void>((resolve, reject) => {
            const child = fork(import.meta.filename, ['--batch', String(i)]);
            child.on('error', reject);
            child.on('exit', (code) =>
              code === 0 ? resolve() : reject(Error(`Batch ${i} failed`)),
            );
          }),
      ),
    );
  }
  const runs: Measurement[] = [];
  for (const i of parts) {
    const rows: Measurement[] = JSON.parse(readFileSync(file(i), 'utf8'));
    for (const [j, row] of rows.entries()) {
      const k = j * workers + i;
      const { preset, mode, parts, assists, physics } = row;
      assert.deepEqual({ preset, mode, parts, assists, physics }, plan[k]);
      runs[k] = row;
    }
  }
  assert.equal(runs.filter(Boolean).length, plan.length);
  const report = { protocol, repeats: 2, runs };
  writeFileSync(join(dir, 'duel-limits.json.gz'), gzipSync(JSON.stringify(report), { level: 9 }));
  console.log('Configurations with identical 120 Hz traces:', runs.length);
}
