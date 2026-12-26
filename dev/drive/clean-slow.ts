import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { HeadlessSimulation } from '../../src/core/simulation';
import { CircuitDriver } from '../../src/core/competition/driver';
import { circuitLayout, parseTrack } from '../../src/shared/circuit/track';
import { circuitPreset, circuitStart, parseSetup } from '../../src/shared/circuit/setup';
import { CleanRun } from '../../src/shared/circuit/clean-run';
import { LapClock } from '../../src/shared/circuit/timing';

const seed = 71;
const track = parseTrack(JSON.parse(readFileSync('public/circuits/gp.json', 'utf8')), 'gp');
const setup = parseSetup({ car: 'ff_compact', id: 'gp' });
const spec = circuitPreset(setup);
const start = circuitStart(setup, track);
const assists = { response: 90, countersteer: 100, stability: 100 };
const axes = new Float64Array(120000 * 3);
async function lap(replay: boolean) {
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, start),
    seed,
    drivingMode: 'Sport',
    presetId: spec.id,
  });
  try {
    const state = sim.getSnapshot();
    const clean = new CleanRun(),
      clock = new LapClock(track, start, undefined, clean);
    const pilot = new CircuitDriver(track, seed, 1, undefined, spec);
    const field = [{ spec, state, loc: clock.loc }];
    let max = 0;
    while (!clean.completed && state.tick * 3 < axes.length) {
      const k = state.tick * 3;
      const u = replay ? pilot.input : pilot.drive(field, 0);
      u.assists = assists;
      if (!replay) {
        axes[k] = Math.min(u.throttle, Math.max(0, Math.min(0.35, (10 - state.speedMs) * 0.55)));
        axes[k + 1] = Math.max(u.brake, Math.min(1, (state.speedMs - 10) * 0.5));
        axes[k + 2] = u.steer;
      }
      u.throttle = axes[k]!;
      u.brake = axes[k + 1]!;
      u.steer = axes[k + 2]!;
      sim.step(u);
      clock.tick(state);
      max = Math.max(max, state.speedMs * 3.6);
    }
    assert.equal(clean.clean, 1);
    assert(max < 40 && clean.lastSeconds > 450);
    return {
      seed,
      assists,
      ticks: state.tick,
      seconds: clean.lastSeconds,
      max,
      clean: clean.clean,
    };
  } finally {
    sim.dispose();
  }
}
const result = await lap(false);
assert.deepEqual(await lap(true), result);
const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/drive/58a';
mkdirSync(dir, { recursive: true });
writeFileSync(dir + '/slow.json', JSON.stringify(result, null, 2) + '\n');
console.log(result);
