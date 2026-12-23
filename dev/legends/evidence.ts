import { sixCylinderTones } from './tone';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { legends, records } from '../../src/shared/circuit/legends';
import { devices } from '../circuit/devices';
import type { drive } from './run';
import type {} from './film';

// The evidence directory is deliberately separate from public and from
// generated tapes. It holds only the small reports needed to audit a run.
const car = legends.find((c) => c === process.argv[2]);
assert(car);
const root = process.argv[3] ?? 'artifacts/legends';
const output = process.argv[4] ?? root + '/evidence/' + car;
mkdirSync(output, { recursive: true });
const read = <T>(name: string): T => JSON.parse(readFileSync(root + '/' + name + '.json', 'utf8'));
const save = (name: string, data: unknown) =>
  writeFileSync(output + '/' + name + '.json', JSON.stringify(data, null, 2) + '\n');
const digest = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
type Report = Awaited<ReturnType<typeof drive>>['report'];
const reports: Report[] = [];
const seeds = [14729, 58313, 91009];
for (const track of ['gp', 'north', 'south']) {
  const suffixes = track === 'north' ? [...devices, ...seeds] : devices;
  for (const key of suffixes) {
    const base: string = car + '-' + track + '-' + key;
    const r: Report = read(base);
    const validation = typeof key === 'number';
    assert(
      r.id === track &&
        r.device === (validation ? 'analog' : key) &&
        r.seed === (validation ? key : 731),
    );
    assert(r.valid === 1 && r.results.length === 1 && !r.results[0]!.fault);
    assert([r.speed, r.vertical, r.angular, r.collisions, r.revisions].every((n) => n === 0));
    const tape = gunzipSync(readFileSync(root + '/' + base + '.f64.gz'));
    assert.equal(tape.length, 32 * r.ticks);
    assert.equal(r.input, digest(tape));
    assert.equal(r.ghost, digest(readFileSync(root + '/' + base + '.ghost')));
    reports.push(r);
  }
}
save('runs', reports);
const holds = read<{
  median: number;
  error: number;
  runs: { seed: number; time: number; pass: boolean; kmTable: { seconds: number }[] }[];
}>(car + '-holdout');
assert.deepEqual(
  holds.runs.map((r) => r.seed),
  seeds,
);
assert.equal(holds.median, holds.runs.map((r) => r.time).sort((x, y) => x - y)[1]);
assert(Math.abs(holds.error) <= 3 && holds.error === 100 * (holds.median / records[car] - 1));
for (const r of holds.runs) {
  assert(r.pass && r.time === reports.find((q) => q.seed === r.seed)?.results[0]?.time);
  assert(Math.abs(r.kmTable.reduce((s, x) => s + x.seconds, 0) - r.time) < 1e-8);
}
save('holdout', holds);
const contacts = read<
  {
    id: string;
    suffix: string;
    samples: number;
    minSpace: number;
    maxPlane: number;
    maxPatch: number;
    landings: { start: number; end: number }[];
  }[]
>(car + '-contacts');
assert.equal(contacts.length, reports.length);
for (const [i, c] of contacts.entries()) {
  const r: Report = reports[i]!;
  assert(c.id === r.id && c.suffix === (r.seed === 731 ? r.device : String(r.seed)));
  assert(c.samples === r.ticks * 12 && c.minSpace > 0 && c.maxPlane < 0.002 && c.maxPatch < 0.001);
  assert.equal(Math.max(0, ...c.landings.map((l) => l.end - l.start)), r.maxAir);
}
save('contacts', contacts);
const folder = 'views/' + car;
const dimensions = read<{ error: (number | null)[] }>(folder);
assert(dimensions.error.every((x) => x === null || Math.abs(x) <= 2));
save('dimensions', dimensions);
const images = output + '/frames';
mkdirSync(images, { recursive: true });
for (const [i, view] of ['front', 'side', 'rear', 'top', 'wing', 'nose'].entries())
  copyFileSync(root + '/' + folder + i + '.webp', images + '/' + view + '.webp');

type Shot = Awaited<ReturnType<Window['legendProbe']['shot']>>;
const views: Record<string, Shot[]> = {};
const audio: Record<string, unknown> = {};
let reference: number[] | undefined;
for (const backend of ['webgpu', 'webgl2']) {
  const src = folder + '/' + backend + '-day';
  const info = read<{
    rate: number;
    seconds: number;
    max: number;
    maxError: number;
    voices: number[];
    missing: number;
  }>(src + '.sound');
  assert(
    info.max < 1 &&
      info.max > 0 &&
      info.maxError < 1e-6 &&
      info.voices[0] === info.voices[1] &&
      !info.missing,
  );
  const pcm = readFileSync(root + '/' + src + '.f32');
  assert.equal(pcm.length, info.seconds * info.rate * 8);
  const log = gunzipSync(readFileSync(root + '/' + src + '.audio.json.gz'));
  const { cues, levels }: { cues: number[][]; levels: number[] } = JSON.parse(log.toString());
  assert(cues.length === info.seconds * 60 && levels.length === cues.length);
  assert(cues.every((c, i) => c[0] === 2 * i + 2 && c.every(Number.isFinite)));
  assert(cues[0]![1]! < 1 && cues.at(-1)![1]! < 1 && cues.some((c) => c[1]! > 100));
  audio[backend] = {
    ...info,
    hash: digest(pcm),
    tones: car === 'gt2' || car === 'gt3' ? sixCylinderTones(pcm, info.rate, cues) : undefined,
    samples: cues.filter((_, i) => i % 12 === 0).map((c, i) => [...c, levels[12 * i]]),
  };
  if (backend === 'webgpu')
    execFileSync('ffmpeg', [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-f',
      'f32le',
      '-ar',
      String(info.rate),
      '-ac',
      '2',
      '-i',
      root + '/' + src + '.f32',
      '-c:a',
      'libopus',
      '-b:a',
      '72k',
      output + '/drive.ogg',
    ]);
  for (const hour of ['day', 'night']) {
    const key = backend + '-' + hour;
    const shots = read<Shot[]>(folder + '/' + key);
    assert(
      shots.length === 12 &&
        shots.every((s) => s.model === car && s.backendName.toLowerCase().endsWith(backend)),
    );
    assert(
      shots.every(
        (s) => s.drawCalls > 0 && s.drawCalls <= 100 && s.minClearance >= 0 && s.maxGap < 0.001,
      ),
    );
    const boards = shots.flatMap((s) => s.inside);
    assert(boards.length && boards.every((t) => !t.blocked && !t.hud));
    const ticks: number[] = shots.map((r) => r.tick);
    if (reference) assert.deepEqual(ticks, reference);
    else reference = ticks;
    views[key] = shots;
    for (const angle of ['chase', 'hood']) {
      const mark = hour === 'day' ? 4824 : 19107;
      const name = key + '-' + mark + '-' + angle;
      execFileSync('cwebp', [
        '-quiet',
        '-q',
        '85',
        root + '/' + folder + '/' + name + '.png',
        '-o',
        images + '/' + name + '.webp',
      ]);
    }
  }
}
save('views', views);
save('audio', audio);
console.log(
  car,
  reports.length,
  'laps',
  contacts.reduce((n, r) => n + r.samples, 0),
  'samples',
  Object.values(views).flat().length,
  'shots',
);
