import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { argv } from 'node:process';
import { file, read, sha } from './art-camera-views.mjs';
import { archive, backends, chrome, directory, evidence, verified } from './competition-proof.mjs';
import { packSamples, unpackSamples } from './competition-frames.mjs';
import { laps } from './competition-results.mjs';

// Hash of every 120 Hz control, pose and rival position from the independent
// replay. Identical inputs across renderers, lighting and viewport sizes.
const digests = {
  'gp-battle-2': '94cf3954d7156f14e7bcebd05995d26ffbfb1ba5b21aeb45f5efc19cf8bfb06a',
  'north-battle-2': '6292ace9d1c20962057c931719d9419b28ab16abda64c0b5075664b834ae4e58',
  'south-battle-2': 'e7415d83c680dec1548fc142ed61d75284fcf886fcd8087f5ba5c1e1a577afca',
  'gp-race-8': '35410d54042f97facbeb21966b9abf5fcaea0e182ec325d6572c0a13a712fda0',
  'north-race-8': '98d046b30d98297bd4131cd5aa712ac3b239aa9bda29f792159daf36c31d5679',
  'south-race-8': 'eb5c7dd37ecf38f2f5b681918ca6d7f47c531e7fa39210c49f0d0cb122857115',
  'north-live-2': '61791da3284d7bd86bfd135f20b4065cbf6df6a80070f517f4e48ae577d4eeda',
  'north-race-2': '5991c1c91e039768a9a43c13ba13695a123364dcab0acb23285dea37a93a4c12',
  'north-race-4': 'bd6c625eccc89a14c64b9ac0d6a71d5b1245f9594e3a0afc43d033e2535e33f5',
  'north-race-6': '41e4cfad84cd873c307f35d7528bafa39d4bd5f7e4d76cf109476d5d4c30a06a',
  long: 'd8a8b30c721745d8a343b16ab60ca2df502c2245789ead8afd885e2f7dc791b7',
};
const expected = {};
function add(group, id, kind, size, stage, height) {
  for (const backend of backends) {
    const key = group + '/' + [id, kind, size, stage, height, backend].join('-');
    assert(!expected[key]);
    expected[key] = { id, kind, size, stage, height, backend, group };
  }
}
for (const stage of ['midday', 'late_night']) {
  for (const id of Object.keys(laps))
    for (const height of [900, 1080]) {
      add('timing', id, 'battle', 2, stage, height);
      add('timing', id, 'race', 8, stage, height);
    }
  for (const size of [2, 4, 6]) add('sizes', 'north', 'race', size, stage, 900);
}
add('sizes', 'north', 'live', 2, 'midday', 900);
add('long', 'north', 'race', 8, 'late_night', 1080);

function capture(dir, key) {
  const path = join(dir, key);
  const row = read(path + '.json');
  row.samples = packSamples(path, row);
  if (row.reentry) row.reentry.samples = packSamples(path + '-again', row.reentry);
  return row;
}
const oldName = (backend) => 'timing/south-race-8-late_night-1080-' + backend;
function collect(dir) {
  const rows = {};
  for (const group of ['timing', 'sizes', 'long']) {
    for (const f of readdirSync(join(dir, group)).filter((s) => s.endsWith('.json'))) {
      const key = group + '/' + f.slice(0, -5);
      assert(expected[key], key);
      rows[key] = capture(dir, key);
    }
  }
  // A pre-fix diagnostic is kept separate from the candidate matrix.
  const old = argv.find((s) => s.startsWith('--before='))?.slice(9);
  let before;
  if (old) {
    const manifest = read(old, 'candidate.json');
    assert.equal(file(old, 'sample.zip'), manifest.zip);
    directory(join(old, 'site'), manifest);
    before = { manifest, rows: backends.map((b) => capture(old, oldName(b))) };
  }
  return { rows, before, heap: read(dir, 'observer-heap.json') };
}

function timing(row, spec, seconds, baseline = false) {
  const { id, kind, size, stage, height, backend } = spec;
  const { tape: t, result: r, summary: s } = row;
  const width = height === 1080 ? 1920 : 1440;
  assert.deepEqual(
    [t.id, t.kind, t.initial.length, t.model, t.seed, t.seconds, t.stride],
    [id, kind, size, 'rr_classic', 71, seconds, size + 10],
  );
  assert.deepEqual(t.initial, kind === 'battle' ? [0, 120] : Array(size).fill(0));
  assert.equal(t.warmup, kind === 'battle' ? (id === 'gp' ? 418 : 417) : kind === 'race' ? 360 : 0);
  assert.equal(t.finish, kind === 'battle' && id === 'gp' ? 3526 : 0);
  assert.equal(t.laps, seconds === 1800 ? 5 : kind === 'race' ? laps[id] : 1);
  const label = [id, kind, size].join('-');
  assert.equal(t.digest, digests[seconds === 1800 ? 'long' : label]);
  assert.deepEqual(
    [r.stage, r.width, r.height, r.ratio, r.backend, r.api],
    [stage, width, height, 1, backend === 'webgpu' ? 'WebGPU' : 'WebGPU→WebGL2', backend],
  );
  assert.equal(r.round, t.finish ? (seconds === 32 ? 2 : 7) : 1);
  assert.deepEqual(r.columns, [
    'ms',
    'round',
    'inputs',
    'active',
    'tick',
    'calls',
    'native',
    'scale',
    'heapMiB',
    'level',
    'speed',
    'physicsMs',
    'triangles',
  ]);
  const frames = unpackSamples(row);
  assert(s.frames > 0 && s.seconds >= seconds && s.topSpeed > 0 && s.heapMiB > 0);
  assert(s.minScale >= 0.8 && s.maxScale <= 1 && s.audible > 0);
  let excess = 0;
  for (let j = 0; j < frames.length; j += r.columns.length) {
    if (Math.max(frames[j + 5], frames[j + 6]) > 100) excess++;
    for (const i of [1, 2, 3, 4, 5, 6, 12]) assert(Number.isSafeInteger(frames[j + i]));
  }
  if (!baseline) {
    assert.equal(excess, 0);
    assert.equal(s.pass, true);
    assert(s.p95 <= 17 && s.p99 <= 33.4 && s.calls <= 100);
  }
  return excess;
}

function check({ rows, before, heap }, manifest) {
  assert.deepEqual(Object.keys(rows).sort(), Object.keys(expected).sort());
  const totals = {};
  for (const [key, spec] of Object.entries(expected)) {
    const { id, group, backend, height, stage } = spec;
    const r = rows[key];
    verified(r, manifest, [
      'circuits/' + id + '.json',
      ...(group === 'long' ? ['circuits/gp.json'] : []),
    ]);
    assert.deepEqual(
      [r.backend, r.stage, r.height, r.width, r.quick, r.sweep],
      [backend, stage, height, height === 1080 ? 1920 : 1440, false, false],
    );
    assert(r.before > 0 && r.after > 0);
    timing(r, spec, group === 'long' ? 1800 : 180);
    assert.equal(Boolean(r.reentry), group === 'long');
    if (r.reentry) {
      assert(r.reentry.menu > 0 && r.reentry.after > 0);
      timing(r.reentry, { ...spec, id: 'gp', kind: 'battle', size: 2 }, 32);
    }
    (totals[group] ??= []).push(r);
  }
  assert.deepEqual([totals.timing.length, totals.sizes.length, totals.long.length], [48, 14, 2]);
  // The separate blank-page control uses the same tapes, with no game.
  // It explains allocation at setup and is excluded from performance totals.
  assert.equal(heap.chrome, chrome);
  assert.equal(heap.zip, manifest.zip);
  assert.equal(heap.rows.length, 6);
  for (const [i, r] of heap.rows.entries()) {
    const seconds = i < 3 ? 180 : 1800;
    const group = seconds === 180 ? 'timing' : 'long';
    const tape = rows[group + '/north-race-8-late_night-1080-webgpu'].tape;
    assert.deepEqual([r.seconds, r.attempt, r.digest], [seconds, 1 + (i % 3), tape.digest]);
    assert.equal(r.inputs, ((seconds + 3) * 120 + tape.warmup) * tape.stride * 8);
    assert.equal(r.buffer, 13 * (seconds + 5) * 180 * 8);
    for (const n of [r.before, r.expanded, r.held, r.released])
      assert(Number.isSafeInteger(n) && n > 0);
  }
  totals.reentry = totals.long.map((r) => r.reentry);
  for (const [group, set] of Object.entries(totals)) {
    const max = (k) => Math.max(...set.map((r) => r.summary[k]));
    const sum = (key, k) => set.reduce((n, r) => n + r[key][k], 0);
    console.log(group, {
      count: set.length,
      frames: sum('summary', 'frames'),
      seconds: sum('summary', 'seconds'),
      activeTicks: sum('result', 'active'),
      calls: max('calls'),
      p95: max('p95'),
      p99: max('p99'),
      rematches: sum('result', 'round') - set.length,
    });
  }
  if (before) {
    assert.equal(
      sha(JSON.stringify(before.manifest)),
      'a2078f34a2dc6320bc24b14ad2572611ecfcf4ab9016774c9c9feba8bbe747ee',
    );
    assert.equal(before.rows.length, 2);
    for (const [i, row] of before.rows.entries()) {
      const key = oldName(backends[i]);
      verified(row, before.manifest, ['circuits/south.json']);
      assert.deepEqual([row.quick, row.sweep], [false, false]);
      assert.deepEqual(row.tape, rows[key].tape);
      const excess = timing(row, expected[key], 180, true);
      console.log(
        '1.47.0 diagnostic',
        backends[i],
        row.summary.calls,
        excess,
        'above 100, now',
        rows[key].summary.calls,
      );
    }
  }
}

// Keep the human-readable measurements tied to the same validated
// samples. The two pre-fix diagnostics are never counted as candidate rows.
function measurements(rows) {
  const lines = [
    'group,circuit,kind,entrants,illumination,width,height,renderer,rounds,seconds,frames,' +
      'p95_ms,p99_ms,maximum_ms,over_33_4_ms,draws_internal,draws_native,scale_min,scale_max,' +
      'heap_before_B,heap_after_B,max_heap_MiB,audible_frames,peak_amplitude,all_inputs,' +
      'active_ticks,missing_inputs,tape_sha256,frame_sha256',
  ];
  function addRow(group, { tape: t, result: r, summary: s, before, menu, after, samples }) {
    const missing = r.active + r.round * t.warmup - r.inputs;
    const values = [
      group,
      t.id,
      t.kind,
      t.initial.length,
      r.stage,
      r.width,
      r.height,
      r.api,
      r.round,
      s.seconds,
      s.frames,
      s.p95,
      s.p99,
      s.worst,
      s.slow,
      s.statsPeak,
      s.native,
      s.minScale,
      s.maxScale,
      before ?? menu,
      after,
      s.heapMiB,
      s.audible,
      s.soundPeak,
      r.inputs,
      r.active,
      missing,
      t.digest,
      samples.hash,
    ];
    assert(values.every((v) => typeof v === 'string' || Number.isFinite(v)));
    lines.push(values.join(','));
  }
  for (const group of ['timing', 'sizes', 'long']) {
    for (const key of Object.keys(rows)
      .filter((k) => expected[k].group === group)
      .sort()) {
      const row = rows[key];
      addRow(group, row);
      if (row.reentry) addRow('reentry', row.reentry);
    }
  }
  assert.equal(lines.length, 67);
  return lines.join('\n') + '\n';
}

const { rows } = evidence('timing', collect, check);
const dir = argv[2] && !argv.includes('--archive') ? join(argv[2], 'checked') : archive;
const csv = join(dir, 'timing.csv');
if (argv[2]) writeFileSync(csv, measurements(rows));
else assert.equal(readFileSync(csv, 'utf8'), measurements(rows));
