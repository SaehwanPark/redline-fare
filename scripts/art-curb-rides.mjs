// Check the packaged city at 60 rendered frames per second of input.
// Each SHA covers the complete per-frame record, including the HUD, four
// wheel distances, surrounding cars and draw calls. Store identical rows once.
import assert from 'node:assert/strict';
import { file, read, sha } from './art-camera-views.mjs';
import { packed, save } from './art-water-strikes.mjs';
import { captureTrim, verifyTrim } from './art-curb-trim.mjs';

export function checkResponses(files, { files: seen, ranges, cached }) {
  assert(seen['index.html']);
  for (const prefix of ['assets/index-', 'assets/vendor-rapier'])
    assert(Object.keys(seen).some((key) => key.startsWith(prefix) && key.endsWith('.js')));
  for (const [key, sum] of Object.entries(seen)) assert.equal(sum, files[key].sha256, key);
  for (const name of cached) assert(seen[name]);
  for (const item of ranges) {
    const r = /^(.+\.ogg) bytes (\d+)-(\d+)\/(\d+)$/.exec(item);
    assert(r && seen[r[1]] && +r[2] <= +r[3] && +r[3] < +r[4]);
    assert.equal(+r[4], files[r[1]].bytes);
  }
}

const withdrawn = '7b7629c00a2777ba2d4725c2a0708be0fc0cef8a6fcf6c19037e86efecedb658';
const args = import.meta.main ? process.argv.slice(2) : [];
const candidate = args[0]?.startsWith('--version=') ? args.shift().slice(10) : '1.38.0';
assert(['1.38.0', '1.39.0'].includes(candidate));
const versions = ['1.32.1', '1.33.0', candidate];
const archive = 'docs/metrics/' + candidate + '-curb-rides.json.gz';
const keyOf = ({ target, backend }) => [target.pickup, target.stage, backend].join('-');
const code = (data) => sha(JSON.stringify(data));

// Keep the first run (wall time through the setup frames) reconstructible.
// Its digest covers the entire original trace. Only display samples may vary.
function firstRun(dir, key, row, frames) {
  const { frames: initial, receipt, ...meta } = read(dir, 'curb-initial', key + '.json');
  assert.deepEqual({ ...meta, receipt: row.receipt }, row);
  assert.equal(initial.length, frames.length);
  const hud = [];
  for (const [i, f] of initial.entries()) if (f.hud !== frames[i].hud) hud.push([i, f.hud]);
  return { digest: code(initial), receipt, hud };
}

export function replayFirst(first, frames) {
  const snapshot = frames.slice();
  let last = -1;
  for (const [i, hud] of first.hud) {
    assert(Number.isInteger(i) && i > last && i < frames.length);
    assert(Number.isInteger(hud) && hud >= 0 && hud !== frames[i].hud);
    snapshot[i] = { ...frames[i], hud };
    last = i;
  }
  assert.equal(code(snapshot), first.digest);
  return snapshot;
}

function capture(folders, keys) {
  const records = {};
  const groups = folders.map((dir, i) => {
    const manifest = read(dir, 'candidate.json');
    assert.equal(manifest.version, versions[i]);
    assert.equal(file(dir, 'sample.zip'), manifest.zip);
    const rows = keys.map((key) => {
      const { frames, ...row } = read(dir, 'curb-rides', key + '.json');
      assert.equal(keyOf(row), key);
      const digest = code(frames);
      records[digest] ??= frames;
      return { ...row, digest, first: firstRun(dir, key, row, frames) };
    });
    return { manifest, rows };
  });
  if (candidate === '1.39.0')
    return { groups, records, trim: captureTrim(folders[2], groups[2].rows) };
  return { groups, records };
}

function inspect(frames, human, fixed) {
  const first = frames.findIndex((f) => f.phase === 'pickup_stop');
  assert(first > 96);
  const entry = frames[first],
    end = frames.at(-1);
  assert.equal(end.phase, 'to_dropoff');
  assert.equal(end.visible, false);
  assert(end.distance < 0.0001);
  assert(entry.speed > 0 && entry.speed <= 30);
  assert.equal(frames[0].tick, 46);
  let peak = entry.speed,
    roll = 0,
    display = 0,
    dropped = false;
  for (const [i, f] of frames.entries()) {
    assert.equal(f.tick, 46 + 2 * i);
    assert.equal(f.hits, 0);
    assert.equal(f.pose, 0);
    assert(f.calls > 0 && f.calls <= 100);
    if (f !== end) assert.equal(f.phase, i < first ? 'to_pickup' : 'pickup_stop');
    if (i <= first) assert.equal(f.visible, human);
    if (!human || dropped) assert(!f.visible);
    if (human && !f.visible && !dropped) {
      if (fixed) assert(f.speed < 0.01 && f.distance < 0.0001);
      dropped = true;
    }
    if (i >= first) peak = Math.max(peak, f.speed);
    if (i === 0) continue;
    const a = frames[i - 1];
    // Two 60 Hz snapshots per 33 ms update. No speed from the future.
    assert(f.hud === Math.round(f.speed) || f.hud === Math.round(a.speed));
    display = Math.max(display, Math.abs(f.speed - f.hud));
    if (i <= first || f === end || !fixed) continue;
    assert(f.active && f.brakes && f.hazards && f.cue === 'quiet');
    assert(f.distance <= a.distance && f.speed <= a.speed + 0.02);
    assert.equal(f.spin.length, 4);
    for (const [j, wheel] of f.spin.entries()) {
      const travel = Math.hypot(f.x - a.x, f.z - a.z);
      roll = Math.max(roll, Math.abs(wheel - a.spin[j] - travel));
    }
  }
  if (fixed) {
    assert.equal(end.tick - entry.tick, 240);
    assert(peak <= entry.speed + 0.02 && roll < 0.00002);
    assert(end.speed < 0.01 && end.hud === 0 && Math.abs(end.rpm - end.idle) < 0.01);
  } else assert(peak > 38 && peak < 43);
  return { first, peak, roll, display };
}

function verify({ groups, records, trim }, images, live) {
  const before = packed('docs/metrics/1.33.0-art.json.gz').build;
  const used = new Set();
  assert.equal(groups.length, 3);
  assert.equal(groups[0].manifest.revision, '2cda62418005f523e7e3b418e90425e29f4d91dc');
  assert.equal(groups[0].manifest.zip, withdrawn);
  assert.equal(groups[1].manifest.revision, before.revision);
  assert.equal(groups[1].manifest.zip, before.zip);
  assert.deepEqual(groups[2].manifest, live);
  const shops =
    live.version === '1.39.0' ? verifyTrim(trim, groups, records, checkResponses) : new Map();
  for (const [j, { rows, manifest }] of groups.entries()) {
    assert.equal(rows.length, 176);
    assert.equal(new Set(rows.map(keyOf)).size, 176);
    assert.equal(manifest.version, versions[j]);
    const pairs = new Map();
    const originalPairs = new Map();
    let changedReadings = 0,
      differentPairs = 0;
    let count = 0,
      rise = 0,
      peak = 0,
      spin = 0,
      hud = 0,
      calls = 0;
    for (const [i, row] of rows.entries()) {
      const image = images[i];
      assert.deepEqual(row.target, image.target);
      assert.equal(row.backend, image.backend);
      assert.equal(row.chrome, image.chrome);
      assert.equal(row.intervalMs, 1000 / 60);
      assert.equal(row.heldFrames, 96);
      assert.deepEqual(row.errors, []);
      // Triangle counts vary with building detail. Keep independent views
      // exact within a build. Only use a different historic call count if
      // both the hidden and forced shop controls proved the difference.
      const { triangles, ...scene } = row.check;
      const { triangles: current, ...framing } = image.check;
      assert(triangles > 0);
      const priorCalls = shops.get(keyOf(row));
      if (j < 2 && priorCalls !== undefined) framing.drawCalls = priorCalls;
      assert.deepEqual(scene, framing);
      assert.equal(triangles, j === 2 ? current : groups[0].rows[i].check.triangles);
      checkResponses(manifest.files, row.receipt);
      const f = records[row.digest];
      used.add(row.digest);
      assert.equal(code(f), row.digest);
      const m = inspect(f, !!image.human, j > 0);
      const key = row.target.pickup + '/' + row.target.stage;
      checkResponses(manifest.files, row.first.receipt);
      inspect(replayFirst(row.first, f), !!image.human, j > 0);
      changedReadings += row.first.hud.length;
      if (originalPairs.has(key) && row.first.digest !== originalPairs.get(key)) differentPairs++;
      originalPairs.set(key, row.first.digest);
      if (pairs.has(key)) assert.equal(row.digest, pairs.get(key), key);
      else pairs.set(key, row.digest);
      if (j > 0) {
        const original = records[groups[0].rows[i].digest];
        assert.equal(
          m.first,
          original.findIndex((s) => s.phase === 'pickup_stop'),
        );
        for (let k = 0; k < m.first; k++)
          for (const v of ['tick', 'x', 'z', 'speed', 'phase', 'visible'])
            assert.equal(f[k][v], original[k][v], key + ' ' + k + ' ' + v);
      }
      // verifyTrim already reconstructed the full digest in the four cases
      // with measured shop submissions. All other digests stay identical.
      if (j === 2 && priorCalls === undefined)
        assert.equal(row.digest, groups[1].rows[i].digest, key);
      count += f.length;
      peak = Math.max(peak, m.peak);
      rise = Math.max(rise, m.peak - f[m.first].speed);
      spin = Math.max(spin, m.roll);
      hud = Math.max(hud, m.display);
      calls = Math.max(calls, ...f.map((v) => v.calls));
    }
    assert.equal(pairs.size, 88);
    console.log(manifest.version, {
      count,
      peak,
      rise,
      spin,
      hud,
      calls,
      changedReadings,
      differentPairs,
    });
  }
  assert.equal(Object.keys(records).length, used.size);
}

if (import.meta.main) {
  const folders = args;
  assert([0, 3].includes(folders.length));
  const {
    manifest,
    curbs: { rows },
  } = packed('docs/metrics/' + candidate + '-release-runs.json.gz');
  const data = folders.length ? capture(folders, rows.map(keyOf)) : packed(archive);
  verify(data, rows, manifest);
  if (folders.length) save(archive, data);
}
