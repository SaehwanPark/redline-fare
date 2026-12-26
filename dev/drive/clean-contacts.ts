import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { HeadlessSimulation } from '../../src/core';
import { CircuitField, stationBefore } from '../../src/core/competition/field';
import { WHITEBOX_TEST_TRACK } from '../../src/data/whitebox-track';
import { CleanRun } from '../../src/shared/circuit/clean-run';
import { circuitLayout } from '../../src/shared/circuit/track';
import { makeInput } from '../headless/scenarios';
import { readTrack } from '../legends/run';
import type { ImpactSample } from '../../src/shared/types';

const seed = 71;
const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/drive/58a';
mkdirSync(dir, { recursive: true });
const gp = readTrack('gp');
const empty = () => ({ vehicle: 0, wall: 0, fixture: 0, cone: 0 });

function probe() {
  const monitor = new CleanRun();
  monitor.begin(0);
  const peak = empty();
  let first: ImpactSample | null = null;
  return {
    sample(tick: number, h: ImpactSample) {
      monitor.sample(tick, true, h);
      peak.vehicle = Math.max(peak.vehicle, h.vehicle);
      peak.wall = Math.max(peak.wall, h.wall);
      peak.fixture = Math.max(peak.fixture, h.fixture);
      peak.cone = Math.max(peak.cone, h.cone);
      if (!first && monitor.fault) first = { ...h };
    },
    result(tick: number) {
      monitor.finish(tick, tick);
      return {
        fault: monitor.lastFault,
        failed: monitor.lastFailedAt,
        awards: monitor.clean,
        peak,
        first,
      };
    },
  };
}

// Isolate a physical collision from path validity. These bench samples are
// not laps. No scenery or collision shapes are added to a driving route.
async function object(kind: 'wall' | 'fixture' | 'cone' | 'curb' | 'lamp' | 'soft' | 'firm') {
  const target = kind === 'soft' ? 0.15 : kind === 'firm' ? 0.2 : 0;
  const shape = {
    id: kind,
    centerX: 0,
    centerZ: target ? 77.2 : 65,
    halfWidthX: 2,
    halfLengthZ: 0.22,
    heightM: 0.8,
    yawRad: 0,
  };
  const layout = {
    ...WHITEBOX_TEST_TRACK,
    walls:
      kind === 'cone' || kind === 'curb'
        ? []
        : [
            {
              ...shape,
              fixture:
                kind === 'fixture'
                  ? ('bench' as const)
                  : kind === 'lamp'
                    ? ('lamp' as const)
                    : ('rail' as const),
            },
          ],
    curbs: kind === 'curb' ? [{ ...shape, heightM: 0.11 }] : [],
    cones: kind === 'cone' ? [{ id: kind, x: 0, z: 65 }] : [],
  };
  const sim = await HeadlessSimulation.create({ layout, seed, drivingMode: 'Sport' });
  try {
    const p = probe(),
      v = sim.getSnapshot(),
      u = makeInput(1);
    let rise = 0,
      peakSpeed = 0;
    for (let tick = 1; tick <= (target ? 2500 : 500); tick++) {
      if (target) u.throttle = v.speedMs < target ? 0.05 : 0;
      sim.step(u);
      p.sample(tick, v.impact);
      peakSpeed = Math.max(peakSpeed, v.speedKmh);
      if (v.position.z < 66 && v.position.z > 62) rise = Math.max(rise, v.position.y);
    }
    const result = p.result(v.tick);
    console.log(kind, result.failed, result.fault, result.peak);
    if (target) {
      assert(result.peak.wall > 0);
      assert.equal(result.fault, kind === 'firm' ? 'wall' : null);
    } else assert.equal(result.fault, kind === 'curb' ? null : kind === 'lamp' ? 'fixture' : kind);
    if (kind === 'curb') assert(v.position.z < 60 && rise > 0);
    sim.reset(seed);
    assert.deepEqual(v.impact, empty());
    return { kind, rise, peakSpeed, ...result };
  } finally {
    sim.dispose();
  }
}

async function racing(kind: 'rear-ai' | 'rear-player' | 'barrier') {
  const start = kind === 'barrier' ? 145 : stationBefore(gp, 145);
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(gp, start),
    seed,
    drivingMode: 'Sport',
  });
  try {
    const preset = sim.getPreset(),
      front = { preset, mode: 'Sport', start, speed: 12 } as const,
      rear = { ...front, start: start - 2, speed: 21 };
    const field = new CircuitField(
      sim,
      gp,
      kind === 'barrier'
        ? [
            { ...front, speed: 36 },
            { ...front, start: 400 },
          ]
        : kind === 'rear-ai'
          ? [front, rear]
          : [rear, front],
      seed,
    );
    const player = field.cars[0]!,
      other = field.cars[1]!,
      p = probe();
    const control =
      kind === 'barrier' ? makeInput(1, 0, 1, 0, false) : makeInput(0, 0, 0, 0, false);
    const count = kind === 'barrier' ? 700 : 90;
    let contacts = 0,
      first = -1;
    for (let tick = 1; tick <= count; tick++) {
      field.step(control);
      const h = player.state.impact;
      p.sample(tick, h);
      if (h.vehicle) {
        assert.equal(h.vehicle, other.state.impact.vehicle);
        if (!contacts++) first = tick;
      }
    }
    const result = p.result(count);
    console.log(kind, first, contacts, result.failed, result.fault, result.peak);
    assert.equal(result.fault, kind === 'barrier' ? 'wall' : 'vehicle');
    if (kind !== 'barrier') assert(first > 0 && first <= result.failed);
    field.reset();
    assert.deepEqual(player.state.impact, empty());
    return { kind, contacts, firstContact: first, ...result };
  } finally {
    sim.dispose();
  }
}

const rows = [];
for (const kind of ['curb', 'wall', 'fixture', 'lamp', 'cone', 'soft', 'firm'] as const) {
  const row = await object(kind);
  assert.deepEqual(await object(kind), row);
  rows.push(row);
}
for (const kind of ['rear-ai', 'rear-player', 'barrier'] as const) {
  const row = await racing(kind);
  assert.deepEqual(await racing(kind), row);
  rows.push(row);
}
writeFileSync(dir + '/contacts.json', JSON.stringify({ seed, rows }, null, 2) + '\n');
