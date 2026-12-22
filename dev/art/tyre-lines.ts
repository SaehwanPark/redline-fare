import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { HeadlessSimulation } from '../../src/core/simulation';
import { VEHICLE_PRESET_ORDER, VEHICLE_PRESETS, type VehicleId } from '../../src/shared/presets';
import {
  TrackPosition,
  circuitLayout,
  parseTrack,
  type Track,
} from '../../src/shared/circuit/track';
import { LapClock, PHYSICS_VERSION } from '../../src/shared/circuit/timing';
import type { VehicleSnapshot } from '../../src/shared/types';
import { applyUpgradeLoadout, DEFAULT_UPGRADE_LOADOUT } from '../../src/shared/upgrades';
import { Driver } from '../circuit/driver';
import { DeviceInput, devices, type Device } from '../circuit/devices';

const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const seed = 71;
const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/art/rubber';
const target = 'src/renderer/tyre-lines.json';
const sample = process.argv.includes('--sample');
const check = process.argv.includes('--check');
assert(!(sample && check));
mkdirSync(dir, { recursive: true });

// Two independent distributions avoid centring a stripe between the tyres.
// Weight the samples by distance to avoid making slower cars paint more rubber.
class Band {
  travelled = 0;
  weighted = 0;
  squares = 0;
  work = 0;
  load = 0;
  braking = 0;

  add(distance: number, x: number, load: number, rubbing: number, brake: number) {
    this.travelled += distance;
    this.weighted += distance * x;
    this.squares += distance * x * x;
    this.work += distance * rubbing;
    this.load += distance * load;
    this.braking += distance * brake * load;
  }

  mean() {
    assert(this.travelled > 0 && this.load > 0);
    return this.weighted / this.travelled;
  }

  variance() {
    return Math.max(0, this.squares / this.travelled - this.mean() ** 2);
  }
}

class Footprints {
  readonly wheel: TrackPosition;
  readonly bands;
  count = 0;
  constructor(readonly track: Track) {
    this.wheel = new TrackPosition(track, 0);
    this.bands = track.points.map(() => [new Band(), new Band()] as const);
  }

  tick(v: Readonly<VehicleSnapshot>, index: number, brake: number) {
    const points = this.track.points;
    const ds = v.speedMs / 120;
    for (const w of v.wheels) {
      if (!w.grounded || w.normalLoadN <= 0) continue;
      this.count++;
      const pos = this.wheel.update(w.worldPos, index);
      const start = points[pos.index]!.s;
      const end = points[pos.index + 1]?.s ?? this.track.length;
      const t = (pos.s - start) / (end - start);
      assert(t >= 0 && t <= 1);
      // Force times relative sliding distance per metre is only an
      // appearance proxy. No tyre or surface parameters are written back.
      const friction =
        Math.abs(w.longitudinalForceN * w.slipRatio) +
        Math.abs(w.lateralForceN * Math.tan(Math.min(0.6, Math.abs(w.slipAngleRad))));
      const side = w.index % 2;
      for (let j = 0; j < 2; j++) {
        const sample = this.bands[(pos.index + j) % points.length]![side]!;
        sample.add(ds * (j ? t : 1 - t), pos.lateral, w.normalLoadN, friction, brake);
      }
    }
  }

  profile() {
    return this.bands.map(([left, right]) => {
      const a = left.mean(),
        b = right.mean(),
        load = left.load + right.load;
      assert(a < b);
      return [
        (a + b) * 0.5,
        (b - a) * 0.5,
        Math.sqrt((left.variance() + right.variance()) * 0.5),
        (left.work + right.work) / load,
        (left.braking + right.braking) / load,
      ];
    });
  }
}

async function drive(map: Footprints, car: VehicleId, device: Device) {
  const { track } = map,
    start = track.points.length - 36;
  const spec = applyUpgradeLoadout(VEHICLE_PRESETS[car], DEFAULT_UPGRADE_LOADOUT).preset;
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, start),
    presetId: car,
    drivingMode: 'Sport',
    seed,
  });
  sim.loadPreset(spec, true);
  const controls = new Driver(track, spec, seed);
  const input = device === 'analog' ? null : new DeviceInput(device, spec);
  controls.input.isDigitalSteer = device === 'keyboard';
  const clock = new LapClock(track, start),
    v = sim.getSnapshot();
  const stride = device === 'mouse' ? 4 : 3;
  const limit = Math.ceil(((1.25 * track.length) / 7) * 120);
  const tape = new Float64Array(limit * stride);
  const count = map.count;
  try {
    for (let t = 0; t < limit; t++) {
      const u = controls.drive(v, clock.loc);
      input?.update(u, v);
      tape[t * stride] = u.throttle;
      tape[t * stride + 1] = u.brake;
      tape[t * stride + 2] = u.steer;
      if (stride === 4) tape[t * stride + 3] = u.mouseSteerNorm;
      sim.step(u);
      clock.tick(v);
      assert(!v.totalCollisions && !sim.getPoseRevision() && v.tick === t + 1);
      if (clock.lap === 1) map.tick(v, clock.loc.index, u.brake);
      if (clock.valid === 1 && clock.best) {
        assert(!clock.lastFault);
        return {
          car,
          device,
          ticks: v.tick,
          samples: map.count - count,
          time: clock.best.time,
          input: sha(new Uint8Array(tape.buffer, 0, v.tick * stride * 8)),
        };
      }
    }
    throw Error(track.id + ' ' + car + ' ' + device + ' missing clean lap');
  } finally {
    sim.dispose();
  }
}

function compress(profile: number[][]) {
  const bytes = Buffer.alloc(6 * profile.length);
  for (const [i, p] of profile.entries()) {
    bytes.writeInt16LE(Math.round(p[0]! * 100), 6 * i);
    for (const [j, scale] of [200, 100, 1000, 255].entries()) {
      const value = Math.round(p[j + 1]! * scale);
      assert(Number.isFinite(value) && value >= 0 && value <= 255, 'out of range ' + i + ' ' + p);
      bytes[6 * i + j + 2] = value;
    }
  }
  return bytes.toString('base64');
}

const manifest: Record<string, { version: number; data: string }> = {};
const evidence = [];
for (const id of ['gp', 'north', 'south'] as const) {
  const source = readFileSync('public/circuits/' + id + '.json');
  const track = parseTrack(JSON.parse(source.toString()), id);
  const map = new Footprints(track);
  const laps = [];
  for (const car of VEHICLE_PRESET_ORDER) {
    for (const device of devices) {
      const lap = await drive(map, car, device);
      laps.push(lap);
      console.log(id, device, car, lap.ticks, lap.samples, lap.time);
      if (sample) break;
    }
    if (sample) break;
  }
  const profile = map.profile();
  const extremes = [0, 1, 2, 3, 4].map((i) => {
    const values = profile.map((r) => r[i]!).sort((a, b) => a - b);
    return [values[0], values[Math.floor(values.length / 2)], values.at(-1)];
  });
  console.log(id, 'profile', JSON.stringify(extremes));
  const report = {
    id,
    pack: sha(source),
    version: track.version,
    seed,
    mode: 'Sport',
    physics: PHYSICS_VERSION,
    laps,
    extremes,
    profile,
  };
  if (!check)
    writeFileSync(join(dir, id + '-lines.json.gz'), gzipSync(JSON.stringify(report), { level: 9 }));
  if (!sample) {
    const data = compress(profile);
    manifest[id] = { version: track.version, data };
    evidence.push({ ...report, profile: undefined, encoded: sha(Buffer.from(data, 'base64')) });
  }
}
if (!sample) {
  const json = JSON.stringify(manifest, null, 2) + '\n';
  if (check) {
    assert.equal(readFileSync(target, 'utf8'), json);
    assert.equal(
      readFileSync(join(dir, 'lines.json'), 'utf8'),
      JSON.stringify(evidence, null, 2) + '\n',
    );
  } else {
    writeFileSync(target, json);
    writeFileSync(join(dir, 'lines.json'), JSON.stringify(evidence, null, 2) + '\n');
  }
}
