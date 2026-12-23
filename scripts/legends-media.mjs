import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { argv } from 'node:process';
import { soundSummary } from '../dev/legends/listening-check.ts';
import { file, read } from './art-camera-views.mjs';
import { packed } from './art-water-strikes.mjs';
import { output, backends, courses, evidence, legends, roads, served } from './legends-proof.mjs';

const lights = ['day', 'night'];
const markers = [4720, 4824, 4887, 11812, 11905, 19107];
const samples = join(output(argv[2]), 'frames');
const reference = (car, name) => read('docs/data/legends', car, name + '.json');
const identify = ({ car, input, poses }) => ({ car, input, poses });

function capture(dir) {
  const images = [],
    sounds = [];
  mkdirSync(samples, { recursive: true });
  for (const car of legends) {
    for (const backend of backends) {
      const key = join(dir, 'listening', car + '-' + backend);
      const audio = read(key + '.json');
      assert.equal(file(key + '.json.gz'), audio.log);
      sounds.push({ ...audio, rows: packed(key + '.json.gz') });
      for (const light of lights) {
        const base = join(dir, 'views', car, backend + '-' + light);
        const scene = read(base + '.json');
        for (const f of scene.frames) {
          if (!f.png) continue;
          const png = base + '-' + f.marker + '-' + (f.hood ? 'hood' : 'chase') + '.png';
          assert.equal(file(png), f.png);
          // Publish one chase and one hood capture for each model, showing
          // both APIs and lighting states. Measurements use the original PNG.
          if (preview(backend, light, f)) {
            const webp = join(samples, car + '-' + light + '.webp');
            execFileSync('cwebp', ['-quiet', '-q', '86', png, '-o', webp]);
            f.preview = file(webp);
          }
        }
        images.push(scene);
      }
    }
  }
  const switches = backends.map((b) => read(dir, 'switches', b + '.json'));
  return { images, sounds, switches };
}

function preview(backend, light, { marker, hood }) {
  return (
    (backend === 'webgpu' && light === 'day' && marker === 4824 && !hood) ||
    (backend === 'webgl2' && light === 'night' && marker === 19107 && hood)
  );
}

function camera(r, car, backend, light) {
  const base = reference(car, 'views')[backend + '-' + light];
  served(r, ['circuits/north.json']);
  assert.equal(r.backend, backend);
  assert.equal(r.car, car);
  assert.equal(r.time, light === 'day' ? 'midday' : 'late_night');
  assert.equal(r.frames.length, markers.length * 2);
  const boards = r.frames.flatMap((f) => f.inside);
  assert(boards.length && boards.every((b) => !b.blocked && !b.hud));
  for (const [i, f] of r.frames.entries()) {
    const old = base[i];
    assert.equal(f.marker, markers[i >> 1]);
    assert.equal(f.hood, Boolean(i % 2));
    assert.equal(f.hood, old.hood);
    assert(f.s >= f.marker && f.s < f.marker + 1);
    assert.equal(f.fov, old.fov);
    assert.equal(f.drawCalls, old.drawCalls);
    assert(f.maxGap < 0.001 && f.minClearance >= 0 && f.patch === 4);
    assert(f.drawCalls > 0 && f.drawCalls <= 100 && f.triangles > 0);
    assert.deepEqual(
      f.inside.map((b) => b.name),
      old.inside.map((b) => b.name),
    );
    assert.deepEqual(f.shift, {
      ticks: f.tick - old.tick,
      metres: f.s - old.s,
      speed: f.speed - old.speed,
      fov: f.fov - old.fov,
      calls: f.drawCalls - old.drawCalls,
      gap: f.maxGap - old.maxGap,
      clearance: f.minClearance - old.minClearance,
    });
    assert.equal(f.vents.length, old.vents?.blades.length ?? 0);
    assert(f.vents.every(([blade, demand]) => blade === demand));
    assert.equal(!!f.wing, !!old.wing);
    if (f.wing) assert.equal(f.wing[0], f.wing[1]);
    assert.equal(!!f.png, f.marker === 4824 || f.marker === 19107);
    if (preview(backend, light, f))
      assert.equal(f.preview, file(samples, car + '-' + light + '.webp'));
    else assert(!f.preview);
  }
}

// The two lights and two renderers can change pixels and rendering cost,
// but must see the same landmark, camera, wheels and moving parts.
function viewState({ tick, s, speed, eye, fov, hood, inside, wing, vents, maxGap, minClearance }) {
  return { tick, s, speed, eye, fov, hood, inside, wing, vents, maxGap, minClearance };
}

function listening(r, car, backend) {
  const prior = reference(car, 'audio')[backend];
  served(r, ['circuits/north.json', 'circuits/ghosts/north-' + car + '.bin']);
  assert.equal(r.car, car);
  assert.equal(r.backend, backend);
  assert(!Object.keys(r.candidate.files).some((k) => k.endsWith('.ogg')));
  assert.equal(r.coast, 720);
  assert.equal(r.brake, 816);
  assert(r.brake < r.rest && r.rest + 360 === r.ticks);
  const { rate, size } = r.stats;
  const stats = soundSummary(r, { rate, size, rows: r.rows });
  assert.deepEqual(stats, r.stats);
  // The flat 21 s reference and inclined approach use different controls
  // and sample rates. Compare the same failure modes, not raw amplitudes.
  assert.equal(prior.seconds, 21);
  assert.deepEqual(prior.voices, [7, 7]);
  assert.equal(prior.missing, stats.missing);
  assert(prior.max > 0 && prior.max < 1 && prior.maxError < 1e-5);
  assert.equal(prior.idle < 1e-5, stats.idle.high < 1e-5);
  if (['idr', 'one', 'evo'].includes(car)) assert(stats.braking.regen > 0);
}

function retire(r, backend) {
  const ghosts = courses.flatMap((id) =>
    legends.map((car) => 'circuits/ghosts/' + id + '-' + car + '.bin'),
  );
  served(r, [...courses.map((id) => 'circuits/' + id + '.json'), ...ghosts]);
  assert.equal(r.backend, backend);
  assert(!r.quick);
  assert.deepEqual(r.warnings, []);
  const tasks = [
    ...courses.flatMap((id) => legends.map((car) => ({ id, car }))),
    ...roads.map((car, i) => ({ id: courses[i % courses.length], car })),
  ];
  assert.equal(r.rows.length, tasks.length * 3);
  const rounds = [];
  for (const [i, row] of r.rows.entries()) {
    const j = i % tasks.length;
    const { round, id, car, time, playing, live, menu, afterExit, retired } = row;
    assert.equal(round, Math.floor(i / tasks.length) + 1);
    assert.deepEqual({ id, car }, tasks[j]);
    assert.equal(time, j % 2 ? 'late_night' : 'midday');
    assert.equal(playing.audio.active, 1);
    assert.equal(playing.sample.created, 11 * (i + 1));
    assert.equal(playing.oscillator.created, 4 * (i + 1));
    assert(playing[backend === 'webgpu' ? 'device' : 'gl'].active > 0);
    for (const kind of ['buffer', 'texture'])
      assert(playing[kind].created > (r.rows[i - 1]?.retired[kind].created ?? 0));
    assert.equal(retired.audio.disposed, i + 1);
    for (const [kind, c] of Object.entries(retired)) {
      const exit = afterExit[kind];
      assert.equal(c.created, exit.created);
      assert(c.disposed >= exit.disposed && c.collected >= exit.collected);
      assert(c.collected + c.disposed <= c.created);
      assert.equal(c.active, 0, kind + ' still live after ' + car);
    }
    assert(live.usedSize > menu.usedSize && menu.usedSize > 0);
    if (j === tasks.length - 1) rounds.push(menu);
  }
  for (const key of ['nodes', 'jsEventListeners', 'backingStorageSize']) {
    assert.equal(rounds[1][key], rounds[2][key]);
  }
  console.log(
    backend,
    r.rows.length,
    rounds.map((m) => m.usedSize),
    rounds.map((m) => m.jsEventListeners),
  );
}

function check({ images, sounds, switches }) {
  assert.equal(images.length, 20);
  assert.equal(sounds.length, 10);
  assert.equal(switches.length, 2);
  let n = 0,
    k = 0;
  for (const car of legends) {
    const first = images[n],
      tone = sounds[k];
    for (const backend of backends) {
      for (const light of lights) {
        const r = images[n++];
        camera(r, car, backend, light);
        assert.deepEqual(identify(r), identify(first));
        assert.deepEqual(r.frames.map(viewState), first.frames.map(viewState));
      }
      const a = sounds[k++];
      listening(a, car, backend);
      assert.deepEqual(identify(a), identify(tone));
    }
    const frames = images.slice(n - 4, n).flatMap((r) => r.frames);
    const peak = (fn) => Math.max(...frames.map(fn));
    console.log(
      car,
      frames.length,
      frames.flatMap((f) => f.inside).length,
      peak((f) => f.drawCalls),
      peak((f) => Math.abs(f.shift.ticks)),
      peak((f) => Math.abs(f.shift.speed)),
      Math.max(...sounds.slice(k - 2, k).map((r) => r.stats.peak)),
    );
  }
  backends.forEach((backend, i) => retire(switches[i], backend));
}

evidence(argv[2], 'media', capture, check);
