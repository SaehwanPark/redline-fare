import { archivePath } from './archive-path.mjs';
import { compareMasks } from './art-shops.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';

const [version, dir, prior] = process.argv.slice(2);
assert(/^\d+\.\d+\.\d+$/.test(version));
const file = (name) => join('docs', 'metrics', version + '-' + name + '.json.gz');
const archive = (path) => JSON.parse(gunzipSync(readFileSync(path)));
const hash = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');
const backends = ['WebGPU', 'WebGL2'];
const rideMaps = ['mini_city', 'philly'];
const pack = 'city-checks';
const braking = ['1.38.0', '1.39.0'].includes(version);
const receipts = braking
  ? archive('docs/metrics/1.33.0-braking.json.gz').keys.trips.slice(0, 3)
  : null;

function collect() {
  const read = (name) => JSON.parse(readFileSync(join(dir, name + '.json'), 'utf8'));
  const log = (name) => readFileSync(join(dir, name + '.log'), 'utf8');
  const { build } = read('broad-webgpu.trace');
  assert.equal(build.zip, hash(archivePath(version)));
  const browsers = backends.map((backend, i) => {
    const key = backend.toLowerCase(),
      prefix = i ? 'gl' : 'gpu';
    const issuance = ['ko', 'en'].map((lang) => {
      const tag = prefix + '-' + lang;
      const line = log('issue')
        .split('\n')
        .find((s) => s.includes('/' + tag + ' peak '));
      assert(line, tag);
      return {
        lang,
        peak: Number(line.split(' ').at(-1)),
        frames: ['title', 'issued', 'offer', 'paid'].map((step) =>
          hash(join(dir, 'license', tag + '-' + step + '.png')),
        ),
      };
    });
    const before = prior ? JSON.parse(readFileSync(join(prior, key + '.json'), 'utf8')) : undefined;
    return {
      backend,
      issuance,
      receipts: log('rides-' + prefix)
        .split('\n')
        .filter((s) => s.startsWith('philly ')),
      before,
      allocation: read('city-allocations/' + key),
      cold: read('cold/local-' + key),
      credits: read('credits/' + key),
      backups: read('backups/' + key),
      rides: rideMaps.map((scene) => read('rides/' + scene + '-' + key + '-draws')),
      poles: read('poles/' + backend),
      shadows: read('poles/' + backend + '.shadows'),
      signals: read('conflicts/' + backend),
      occlusion: read('traffic/' + backend),
      movement: ['straight', 'pan'].map((scene) => read('traffic/' + backend + '-' + scene)),
    };
  });
  return {
    build,
    browsers,
    architecture: JSON.parse(log('facade').trim().split('\n').at(-1)),
    shops: archive(join(dir, 'shops.json.gz')),
    fixtures: archive(join(dir, 'fixtures.json.gz')),
    impacts: read('all-poles'),
    poles: read('poles'),
    parked: read('parked'),
    queue: read('released-queue'),
    routes: read('traffic/route-continuity'),
    examples: read('traffic/blocked-examples'),
    continuity: ['rush', 'night'].map((id) => read('continuity-' + id)),
    initial: log('continuity'),
    conflicts: read('conflicts'),
    anchors: Array.from({ length: 44 }, (_, i) => read('anchors/' + i)),
    traversal: read('anchors-summary'),
    license: read('license'),
    journeys: read('journeys'),
    saved: read('progression'),
  };
}

const data = dir ? collect() : archive(file(pack));
const {
  build,
  architecture,
  shops,
  fixtures,
  impacts,
  poles,
  parked,
  queue,
  anchors,
  traversal,
  journeys,
  license,
  saved,
} = data;
assert.equal(build.version, version);
const views = dir ? undefined : archive(file('art'));
if (views) assert.deepEqual(build, views.build);
const revision = build.revision;
assert(
  architecture.shops === 6504 &&
    architecture.blocks === 197 &&
    architecture.bottom > 2.7 &&
    architecture.gap > 0 &&
    architecture.offset < 0.0001,
);
assert.equal(shops.length, 8);
assert.equal(new Set(shops.map((row) => row.name)).size, 8);
for (const row of shops) {
  const fixed = ['1.31.0', '1.31.1', '1.32.0', '1.32.1', '1.38.0', '1.39.0'].includes(version);
  assert.deepEqual(
    row.after,
    fixed ? { ...build, cameraRevision: 'b086436e2ea29a263c858c8a7395071c5d54b72e' } : build,
  );
  assert.deepEqual(compareMasks(row.a, row.b), { missing: row.missing, ok: true });
  if (views) assert.equal(row.input, views.files[row.name].trace.state.input);
  if (row.name.startsWith('broad-')) {
    // A vanished fascia must not count as a fix to the target strip.
    // Require a reduction on pairs visible in both captures.
    const key = (s) => s.row + '/' + s.index;
    const now = new Map(row.b.visible.map((s) => [key(s), s]));
    const common = row.a.visible.filter((s) => now.has(key(s)));
    const repeated = common.filter((s, i) => {
      const previous = common[i - 1];
      return (
        previous?.row === s.row && previous.index + 1 === s.index && previous.profile === s.profile
      );
    });
    assert(repeated.length > 0);
    for (const r of repeated)
      assert.notEqual(now.get(key(r)).profile, now.get(r.row + '/' + (r.index - 1)).profile);
  }
  assert(row.ok);
}
assert.equal(fixtures.all.length, 3897);
assert.equal(new Set(fixtures.all.map((row) => row.id)).size, 3897);
assert(
  fixtures.flags === 422 && fixtures.all.every((row) => row.tiles.length && row.error < 0.002),
);
assert.equal(fixtures.runs.length, 1152);
assert.equal(fixtures.runs.filter((row) => !row.hit).length, 768);
for (const r of fixtures.runs)
  assert(r.gap > 0 ? !r.hit && r.progress > 4 && Math.abs(r.minimum - r.gap) < 0.01 : r.hit);
const required = new Set(
  fixtures.all.flatMap((r) =>
    ['signal', 'lamp'].includes(r.kind) ? [r.id + '/8', r.id + '/20'] : [],
  ),
);
assert.equal(required.size, 3094);
for (const r of impacts) {
  assert(required.delete(r.id + '/' + r.speedMs));
  assert(
    r.tick > 0 && r.impulseNs > 0 && r.enabled !== r.broken && r.broken === (r.speedMs === 20),
  );
  assert.deepEqual(r.impacts, [r.id]);
}
assert.equal(required.size, 0);
assert.equal(poles.boundary.length, 48);
assert.equal(new Set(poles.boundary.map((p) => p.preset)).size, 8);
for (const p of poles.boundary) {
  assert(p.count === 1 && p.penalties === 1);
  assert.equal(p.broken, Number(p.offset === 0 && p.speed > p.threshold));
}
assert(
  poles.returns.length === 4 &&
    poles.returns.every((r) => !r.second.count && r.restored.count === 1),
);
for (const stamp of [
  parked.source,
  queue.revision,
  traversal.commit,
  license.commit,
  journeys.commit,
])
  assert.equal(stamp, revision);
assert(
  parked.rows.length === 192 && parked.spanSec === 75 && parked.rows.every((r) => !r.hits.length),
);
assert(queue.data.some((c) => c.moved > queue.end));
assert(
  queue.data.every(
    (c) =>
      !c.retired &&
      c.moved > c.tick &&
      c.moved <= queue.end + queue.timeout &&
      (c.gap === null || c.gap >= 0),
  ),
);
assert(
  anchors.length === 44 &&
    traversal.attempted === 44 &&
    traversal.passed === 44 &&
    !traversal.unresolved,
);
for (const field of ['pickupAnchorId', 'dropoffAnchorId'])
  assert.equal(new Set(anchors.map((a) => a[field])).size, 44);
for (const r of anchors)
  assert(
    r.passed &&
      !r.failure &&
      !r.unresolved &&
      r.commit === revision &&
      r.sweepId === traversal.sweepId,
  );
assert(
  license.skills === 100 &&
    license.road === (braking ? 100 : 97) &&
    license.settlements === 1 &&
    license.report.totalPayout === (braking ? 162 : 152),
);
assert(
  license.report.collisionsDuringRide === 0 &&
    journeys.log.length === (braking ? 41 : 42) &&
    journeys.log.every((r) => !r.failure),
);
assert(data.continuity.every((r) => !r.summary.visible));
assert.equal(data.initial.match(/ 0 overlaps in 500 starts/g)?.length, 4);
assert.equal(data.conflicts.length, 88);
assert(data.conflicts.filter((r) => !r.name.includes('-direct-')).every((r) => r.impact === 0));
assert.equal(new Set(data.routes.map((r) => r.seed + '/' + r.presetId)).size, 64);
assert(data.routes.length === 64 && data.routes.every((r) => r.peak <= 48 && !r.failures.length));
assert.equal(data.examples.length, 16);
console.log(
  version,
  build.revision,
  impacts.length,
  'pole contacts,',
  anchors.length,
  'rides,',
  queue.data.length,
  'restarts',
);

function checkShadows({ poles, shadows }) {
  assert.equal(poles.length, 144);
  assert.equal(shadows.length, 12);
  for (let n = 0; n < 4; n++) {
    const scene = poles.slice(n * 36, n * 36 + 36),
      first = scene[0],
      down = scene[23],
      end = scene.at(-1);
    assert(!first.broken && down.broken && !end.broken && down.upright < 0.8);
    assert(end.upright === 1 && end.hits === 1 && end.sounds === 1 && end.pulses === 1);
    assert.deepEqual(first.attachments, end.attachments);
    for (const r of scene) {
      assert(r.lights === r.signs && r.peak <= 100 && r.cast && r.colliders === 2);
      if (!r.away) assert.notEqual(r.broken, r.enabled);
      if (!r.away && r.id.startsWith('lamp')) assert.equal(r.lampParts, r.broken ? 0 : 4);
    }
    const probes = shadows.slice(n * 3, n * 3 + 3);
    for (const p of probes)
      assert(p.tick === scene[p.frame].tick && p.isolated.pixels > 10 && (p.dark || p.pixels > 10));
    const [a, b, c] = probes.map((p) => p.isolated);
    assert(Math.hypot(a.x - b.x, a.y - b.y) > 50 && Math.hypot(a.x - c.x, a.y - c.y) < 25);
  }
}
assert.equal(data.browsers.length, 2);
for (const [i, b] of data.browsers.entries()) {
  const { backend, movement, signals, occlusion, backups, cold, allocation, before, credits } = b;
  const key = backend.toLowerCase();
  assert.equal(backend, backends[i]);
  checkShadows(b);
  assert.equal(movement.length, 2);
  for (const observed of movement) {
    assert.equal(observed.length, 600);
    for (const r of observed)
      assert(
        r.instances === r.active &&
          r.active <= 48 &&
          r.peak <= 100 &&
          r.maxStep < 0.5 &&
          !r.projected.some((e) => e.visible),
      );
  }
  assert(occlusion.length === 16 && occlusion.every((r) => r.same && r.control && r.peak <= 100));
  assert(
    signals.length === 46 && signals.some((r) => r.signals === 3) && signals.at(-1).brake === 420,
  );
  assert.deepEqual(
    b.issuance.map((r) => r.lang),
    ['ko', 'en'],
  );
  for (const r of b.issuance)
    assert(r.peak > 0 && r.peak <= 100 && r.frames.length === 4 && new Set(r.frames).size === 4);
  assert(!cold.errors.length && !credits.errors.length && !backups.errors.length);
  assert(cold.wireBytes > 0 && Math.max(cold.wireBytes, cold.timingBytes) <= 20000000);
  assert(
    credits.version === version &&
      credits.backend === key &&
      backups.backend === key &&
      backups.invalidRejected > 0,
  );
  assert.equal(backups.completed, saved.completedCalls);
  assert.equal(backups.wallet, saved.wallet);
  assert.deepEqual(backups.garage, saved.ownedVehicleIds);
  assert.deepEqual(
    b.rides.map((r) => r.scene),
    rideMaps,
  );
  for (const r of b.rides)
    assert(
      r.backend === key && r.peak === Math.max(...r.draws) && r.peak <= 100 && r.overBudget === 0,
    );
  assert.deepEqual(
    b.receipts,
    receipts
      ? receipts.map(
          ({ frame, report, progression }, i) =>
            `philly ${i + 1} ${frame} +$${report.totalPayout} ${progression.wallet}`,
        )
      : ['philly 1 3348 +$147 147', 'philly 2 8514 +$259 406', 'philly 3 15139 +$232 638'],
  );
  assert.equal(allocation.backend, key);
  assert.equal(allocation.chrome, cold.browser);
  assert(
    allocation.frames === (receipts ? receipts[0].frame - 1000 : 2348) &&
      allocation.startFrame === 1000 &&
      allocation.interval === 4096,
  );
  if (before) {
    assert.equal(before.frames, 2348);
    for (const field of ['backend', 'chrome', 'startFrame', 'interval'])
      assert.equal(before[field], allocation[field]);
  }
  console.log(
    backend,
    backups.completed,
    'restored calls,',
    allocation.bytesPerFrame,
    'sampled bytes per frame',
  );
}
if (dir) writeFileSync(file(pack), gzipSync(JSON.stringify(data), { level: 9 }));
