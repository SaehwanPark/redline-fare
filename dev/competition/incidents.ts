import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { HeadlessSimulation } from '../../src/core';
import { CircuitField, stationBefore } from '../../src/core/competition/field';
import { brakingPlan, gap } from '../../src/core/competition/driver';
import { circuitLayout, type Track } from '../../src/shared/circuit/track';
import { circuitPreset, parseSetup, courses } from '../../src/shared/circuit/setup';
import { readTrack } from '../legends/run';
import { Driver } from '../circuit/driver';
import { sourceRevision } from '../headless/revision';
import { yawFromQuat, clamp } from '../../src/shared/math';

const tests = ['left', 'right', 'follow', 'brake', 'rear', 'spin', 'tiles'] as const;
const preset = circuitPreset(parseSetup({}));
const out = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/competition/28';
mkdirSync(out, { recursive: true });
async function exercise(track: Track, name: (typeof tests)[number]) {
  const seed = name === 'right' ? 72 : 71;
  const plan = brakingPlan(track, 5.1, 4.5);
  const corner = plan.findIndex((s, i) => s < 19 && s > 17 && s > plan[(i + 1) % plan.length]!);
  const straight =
    track.id === 'north' && (name === 'left' || name === 'right') ? track.length - 18400 : 145;
  const start = name === 'brake' ? corner : stationBefore(track, straight);
  const other =
    name === 'tiles'
      ? stationBefore(track, track.length / 2)
      : name === 'spin'
        ? stationBefore(track, 210)
        : name === 'rear' || name === 'follow'
          ? start - 2
          : name === 'brake'
            ? start
            : start - 6;
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, start),
    drivingMode: 'Sport',
    seed,
  });
  try {
    sim.loadPreset(preset, true);
    const field = new CircuitField(
      sim,
      track,
      [
        {
          preset,
          mode: 'Sport',
          start,
          speed: name === 'brake' ? 24 : 12,
          lateral: name === 'brake' ? 1.65 : 0,
        },
        {
          preset,
          mode: 'Sport',
          start: other,
          speed: name === 'spin' ? 0 : name === 'follow' ? 12 : name === 'brake' ? 24 : 21,
          lateral:
            name === 'brake' ? -1.65 : name === 'spin' ? track.points[other]!.right + 0.18 : 0,
          yaw: name === 'spin' ? Math.PI * 0.59 : 0,
        },
      ],
      seed,
    );
    const a = field.cars[0]!,
      b = field.cars[1]!;
    const driver = new Driver(track, preset, seed);
    const lanes = new Set<string>(),
      cells = [new Set<string>(), new Set<string>()];
    let maxAir = 0,
      air = 0,
      impact = 0,
      minimum = Infinity,
      alongside = 0,
      braking = 0,
      pass = 0,
      reentry = 0,
      overlap = 0;
    sim.eventBus.subscribe((e) => {
      if (e.type === 'collision' && e.targetKind === 'npc') impact++;
    });
    const n =
      name === 'tiles'
        ? 4800
        : name === 'brake'
          ? 90
          : name === 'rear'
            ? 180
            : name === 'spin'
              ? 1800
              : name === 'follow'
                ? 600
                : 720;
    for (let tick = 1; tick <= n; tick++) {
      const u = driver.drive(a.state, a.loc, name === 'brake' ? 1.65 : 0);
      if (name !== 'tiles' && name !== 'spin' && name !== 'brake') {
        u.throttle = clamp((12 - a.state.speedMs) * 0.5 + 0.05, 0, 1);
        u.brake = clamp((a.state.speedMs - 12) * 0.5, 0, 1);
      }
      field.step(u);
      const d = gap(a.loc.s, b.loc.s, track.length);
      lanes.add(b.driver.tactic);
      if (Math.abs(d) < preset.halfLengthM * 2) {
        alongside++;
        minimum = Math.min(minimum, Math.abs(b.loc.lateral - a.loc.lateral));
        if (u.brake > 0.05 && b.driver.input.brake > 0.05) braking++;
        if (!pass && d >= 0 && name !== 'brake') pass = Math.sign(b.loc.lateral - a.loc.lateral);
      }
      if (name === 'rear') {
        assert(d < 0, 'rear impact passed through the other body');
        overlap = Math.max(overlap, 2 * preset.halfLengthM - Math.abs(d));
      }
      if (
        !reentry &&
        Math.abs(b.loc.lateral) < 1 &&
        b.state.speedMs > 5 &&
        b.driver.tactic !== 'return'
      ) {
        const p = track.points[b.loc.index]!,
          yaw = yawFromQuat(b.state.rotation);
        if (p.rx * Math.cos(yaw) - p.rz * Math.sin(yaw) > 0.95) reentry = tick;
      }
      for (let j = 0; j < 2; j++) {
        const v = field.cars[j]!.state;
        cells[j]!.add(Math.floor(v.position.x / 200) + ',' + Math.floor(v.position.z / 200));
      }
      air = a.state.groundedWheels && b.state.groundedWheels ? 0 : air + 1;
      maxAir = Math.max(air, maxAir);
    }
    const report = {
      id: track.id,
      name,
      seed,
      start,
      other,
      n,
      lanes: [...lanes],
      maxAir,
      impact,
      pairs: b.contact.impacts,
      pass,
      alongside,
      minimum,
      braking,
      reentry,
      overlap,
      cells: cells.map((s) => s.size),
      collisions: field.cars.map((c) => c.state.totalCollisions),
      end: [b.loc.s, b.loc.lateral, b.state.speedMs],
    };
    return report;
  } finally {
    sim.dispose();
  }
}
const reports = [];
for (const { id } of courses) {
  const track = readTrack(id);
  for (const name of tests) {
    const r = await exercise(track, name);
    console.log(JSON.stringify(r));
    const impacts = name === 'rear' ? 1 : 0;
    assert.equal(r.impact, impacts);
    assert.equal(r.pairs, impacts);
    assert.deepEqual(r.collisions, [impacts, impacts]);
    assert(r.maxAir <= 1 && r.overlap < 0.025);
    if (name === 'left' || name === 'right') {
      assert.equal(r.pass, name === 'left' ? -1 : 1);
      assert(r.lanes.includes('attack') && r.lanes.includes('alongside'));
      assert(r.alongside > 0 && r.minimum > 2 * preset.halfWidthM);
    } else if (name === 'follow') {
      assert.deepEqual(r.lanes, ['follow']);
      assert.equal(r.alongside, 0);
    } else if (name === 'brake') {
      assert.equal(r.braking, r.n);
      assert(r.minimum > 2 * preset.halfWidthM);
    } else if (name === 'spin') {
      assert(r.lanes.includes('return') && r.reentry > 0 && r.reentry < 600);
      assert(Math.abs(r.end[1]!) < 1);
    } else if (name === 'tiles') {
      assert(r.cells.every((n) => n >= 7));
    }
    assert.deepEqual(await exercise(track, name), r);
    reports.push(r);
  }
}
writeFileSync(out + '/incidents.json', JSON.stringify({ revision: sourceRevision(), reports }));
