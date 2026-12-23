import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { HeadlessSimulation } from '../../src/core';
import { CircuitField, stationBefore } from '../../src/core/competition/field';
import { circuitLayout } from '../../src/shared/circuit/track';
import { LapClock } from '../../src/shared/circuit/timing';
import { circuitPreset, parseSetup, courses } from '../../src/shared/circuit/setup';
import { VEHICLE_PRESET_ORDER, isVehicleId } from '../../src/shared/presets';
import { legends } from '../../src/shared/circuit/legends';
import { readTrack } from '../legends/run';
import { Driver } from '../circuit/driver';
import { sourceRevision } from '../headless/revision';

const [model, course, seedText] = process.argv.slice(2);
const id = courses.find((c) => c.id === course)!.id;
const car = [...VEHICLE_PRESET_ORDER, ...legends].find((c) => c === model)!;
const seed = Number(seedText);
const track = readTrack(id);
const setup = parseSetup({ id, car, legend: car, group: isVehicleId(car) ? 'road' : 'legends' });
const preset = circuitPreset(setup),
  mode = setup.mode;
const positions = [100, 125].map((m) => stationBefore(track, m));
const out = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/competition/28/pairs';
mkdirSync(out, { recursive: true });
async function run(tape?: Float64Array) {
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, positions[0]!),
    presetId: preset.id,
    drivingMode: mode,
    seed,
  });
  try {
    sim.loadPreset(preset, true);
    const field = new CircuitField(
      sim,
      track,
      positions.map((start) => ({ preset, mode, start })),
      seed,
    );
    const driver = new Driver(track, preset, seed);
    const clocks = positions.map((j) => new LapClock(track, j));
    const axes = tape ?? new Float64Array(3 * 120 * Math.ceil(track.length / 10 + 60));
    const history = createHash('sha256');
    const row = new Float64Array(12);
    const log: number[][] = [];
    const contacts: number[][] = [];
    const gates = [0, 0],
      finish = [0, 0];
    let stopped = 0,
      maxStop = 0;
    const input = driver.input;
    const first = field.cars[0]!;
    let leader = 0;
    for (let i = 0; i < axes.length; i += 3) {
      if (!tape) {
        driver.drive(first.state, first.loc);
        axes[i] = input.throttle;
        axes[i + 1] = input.brake;
        axes[i + 2] = input.steer;
      } else {
        input.throttle = axes[i]!;
        input.brake = axes[i + 1]!;
        input.steer = axes[i + 2]!;
      }
      field.step(input);
      const tick = first.state.tick;
      let moving = false;
      for (let j = 0; j < 2; j++) {
        const car = field.cars[j]!,
          v = car.state,
          clock = clocks[j]!;
        clock.tick(v);
        const k = j * 6;
        row[k] = v.position.x;
        row[k + 1] = v.position.y;
        row[k + 2] = v.position.z;
        row[k + 3] = car.distance;
        row[k + 4] = car.contact.mask;
        row[k + 5] = v.speedMs;
        if (v.speedMs > 0.5) moving = true;
        if (
          !finish[j] &&
          (clock.lastFault ||
            clock.fault ||
            !Number.isFinite(car.distance + v.speedMs + v.position.y))
        )
          throw Error(
            [
              tick,
              j,
              car.loc.s,
              car.loc.lateral,
              v.speedKmh,
              clock.fault,
              clock.lastFault,
              car.driver.tactic,
              v.totalCollisions,
            ].join('/'),
          );
        const gate = gates[j]!;
        if (gate < track.gates.length && car.distance >= track.points[track.gates[gate]!]!.s) {
          log.push([tick, j, gate]);
          gates[j] = gate + 1;
        }
        if (!finish[j] && clock.valid) {
          finish[j] = tick;
          log.push([tick, j, -1]);
        }
      }
      history.update(row);
      if (first.contact.began) contacts.push([tick, first.contact.began]);
      const next = field.cars[1]!.distance > first.distance ? 1 : 0;
      if (next !== leader) {
        leader = next;
        log.push([tick, leader, -2]);
      }
      stopped = moving ? 0 : stopped + 1;
      maxStop = Math.max(stopped, maxStop);
      if (finish[0] && finish[1]) {
        assert.equal(sim.getPoseRevision(), 0);
        assert(maxStop < 1200);
        assert.deepEqual(gates, [track.gates.length, track.gates.length]);
        const controls = axes.subarray(0, i + 3);
        return {
          controls,
          report: {
            id,
            car: model,
            seed,
            finish,
            leader,
            contacts,
            maxStop,
            gates,
            log,
            input: createHash('sha256').update(controls).digest('hex'),
            history: history.digest('hex'),
          },
        };
      }
    }
    throw Error(
      'Time limit ' + field.cars.map((c) => [c.loc.s, c.state.speedKmh, c.driver.tactic]),
    );
  } finally {
    sim.dispose();
  }
}
const result = await run();
if (!process.argv.includes('--trial'))
  assert.deepEqual((await run(result.controls)).report, result.report);
writeFileSync(
  out + '/' + [car, id, seed].join('-') + '.json',
  JSON.stringify({ revision: sourceRevision(), ...result.report }),
);
console.log(car, id, seed, result.report.finish, result.report.contacts.length);
