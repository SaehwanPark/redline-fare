import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { CircuitDriver } from '../../src/core/competition/driver';
import { mountainSimulation } from '../../src/mountain-simulation';
import { CleanRun } from '../../src/shared/circuit/clean-run';
import { circuitPreset, parseSetup } from '../../src/shared/circuit/setup';
import { LapClock } from '../../src/shared/circuit/timing';
import { parseTrack } from '../../src/shared/circuit/track';
import { build, hash, verifiedSite } from '../mountain/site';

// Reproduce the failed preview on the original 57C tape. The second car
// performs the old fixture's extra reset and supplies both cars' inputs.
verifiedSite();
const track = parseTrack(
  JSON.parse(readFileSync(join(build, 'circuits/haruna.json'), 'utf8')),
  'haruna',
);
const spec = circuitPreset(parseSetup({ car: 'ff_compact' }));
const cases = await Promise.all(
  [false, true].map(async (reset) => {
    const sim = await mountainSimulation(track, 10, 'ff_compact', 71);
    if (reset) sim.loadPreset(spec, true);
    const clean = new CleanRun();
    return {
      reset,
      sim,
      clean,
      clock: new LapClock(track, 10, undefined, clean),
      state: sim.getSnapshot(),
    };
  }),
);
try {
  const fixture = cases[1]!;
  const field = [{ spec, state: fixture.state, loc: fixture.clock.loc }];
  const pilot = new CircuitDriver(track, 71, 1, undefined, spec);
  const tape = new Float64Array(60181 * 3);
  let diverged;
  for (let t = 0; t < tape.length / 3; t++) {
    const raw = pilot.drive(field, 0);
    tape[t * 3] = raw.throttle;
    tape[t * 3 + 1] = raw.brake;
    tape[t * 3 + 2] = raw.steer;
    for (const { sim, clock, state, clean } of cases) {
      if (clean.fault) continue;
      sim.step(raw);
      clock.tick(state);
    }
    if (!diverged) {
      const samples = cases.map(({ state }) => [
        state.position.x,
        state.position.y,
        state.position.z,
        state.speedMs,
      ]);
      if (samples[0]!.some((v, i) => v !== samples[1]![i])) diverged = { tick: t + 1, samples };
    }
  }
  const runs = cases.map(({ reset, clean, state }) => ({
    reset,
    fault: clean.fault,
    failed: clean.failedAt,
    finish: clean.lastFinish,
    time: clean.lastSeconds,
    ticks: state.tick,
  }));
  const evidence = JSON.parse(
    gunzipSync(readFileSync('docs/data/drive/62a/initial.json.gz')).toString(),
  );
  const input = hash(Buffer.from(tape.buffer));
  assert.deepEqual({ input, diverged, runs }, evidence);
  console.log(
    '57C input',
    input,
    'first difference',
    diverged?.tick,
    'wall',
    runs[0]!.failed,
    'reset finish',
    runs[1]!.finish,
  );
} finally {
  for (const { sim } of cases) sim.dispose();
}
