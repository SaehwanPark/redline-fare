import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { HeadlessSimulation } from '../../src/core/simulation';
import { CircuitDriver } from '../../src/core/competition/driver';
import { guideProfile } from '../../src/data/guide-profile';
import { CornerGuide, guidePaces, type GuidePace } from '../../src/shared/circuit/guide';
import { circuitLayout, type Track } from '../../src/shared/circuit/track';
import { LapClock } from '../../src/shared/circuit/timing';
import { encodeGhost, GhostRecorder } from '../../src/shared/circuit/ghost';
import { circuitPreset, parseSetup, recordKey, type Setup } from '../../src/shared/circuit/setup';
import { models } from '../../src/shared/circuit/grid';
import {
  DEFAULT_SETTINGS,
  STOCK_ASSISTS,
  type DriverAssists,
} from '../../src/shared/driver-settings';
import { readTrack } from '../legends/run';
import { sourceRevision } from '../headless/revision';
import { makeInput } from '../headless/scenarios';

const output = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/duel/37';
mkdirSync(output, { recursive: true });
const previous = resolve(process.argv[2] ?? output + '/before', 'src');
const old: {
  simulation: { HeadlessSimulation: typeof HeadlessSimulation };
  setup: {
    parseSetup: typeof parseSetup;
    recordKey: typeof recordKey;
    circuitPreset: typeof circuitPreset;
  };
  timing: { LapClock: typeof LapClock };
  ghost: { GhostRecorder: typeof GhostRecorder; encodeGhost: typeof encodeGhost };
} = {
  simulation: await import(previous + '/core/simulation.ts'),
  setup: await import(previous + '/shared/circuit/setup.ts'),
  timing: await import(previous + '/shared/circuit/timing.ts'),
  ghost: await import(previous + '/shared/circuit/ghost.ts'),
};
assert(!('guidePace' in old.setup.parseSetup({})), 'Expected the Phase 36 source tree');
const seed = 731;
const round = (x: number) => Math.round(x * 100) / 100;
const hash = (data: Uint8Array | string) => createHash('sha256').update(data).digest('hex');

interface Marker {
  s: number;
  warning: number;
  kmh: number;
  target: number;
  braking: number;
  actual: number;
}

// One run follows the new guide's road marks with the existing centre-line
// controller. Replay only the recorded raw axes in the previous checkout.
async function drive(
  track: Track,
  setup: Setup,
  assists: DriverAssists,
  pace: GuidePace,
  tape: Float64Array,
  replay: boolean,
) {
  const start = track.points.length - 36;
  const preset = (replay ? old.setup.circuitPreset : circuitPreset)(setup);
  const mode = setup.mode;
  const sim = await (replay ? old.simulation.HeadlessSimulation : HeadlessSimulation).create({
    layout: circuitLayout(track, start),
    drivingMode: mode,
    seed,
  });
  const settings = { ...DEFAULT_SETTINGS, assists };
  const key = replay
    ? old.setup.recordKey(old.setup.parseSetup(setup), track.version, settings)
    : recordKey(setup, track.version, settings);
  try {
    sim.loadPreset(preset, true);
    const guide = replay
      ? null
      : new CornerGuide(track, true, guideProfile(preset, mode, assists), pace);
    const clock = new (replay ? old.timing.LapClock : LapClock)(track, start);
    const recorder = new (replay ? old.ghost.GhostRecorder : GhostRecorder)();
    const v = sim.getSnapshot(),
      loc = clock.loc,
      self = { state: v, spec: preset, loc };
    const pilot = new CircuitDriver(track, seed);
    const input = makeInput(0, 0, 0, 0, false);
    input.assists = assists;
    const pose = new Float64Array(7);
    const path = createHash('sha256');
    const marks: Marker[] = (track.id === 'gp' ? [643, 3427, 4566] : [635, 3645, 5732]).map(
      (s) => ({
        s,
        warning: 0,
        kmh: 0,
        target: 0,
        braking: 0,
        actual: 0,
      }),
    );
    let ghost = '',
      maxSide = 0,
      off = 0,
      count = 0;
    for (let j = 0; j < tape.length && clock.lap < 2; j += 3) {
      if (!guide) {
        input.throttle = tape[j]!;
        input.brake = tape[j + 1]!;
        input.steer = tape[j + 2]!;
      } else {
        guide.update(loc, v.speedMs);
        const target = Math.min(
          guide.limits[loc.index]!,
          guide.limits[(loc.index + 1) % track.points.length]!,
        );
        const u = pilot.roll(self, target);
        input.throttle = tape[j] = u.throttle;
        input.brake = tape[j + 1] = u.brake;
        input.steer = tape[j + 2] = u.steer;
        if (clock.lap === 1)
          for (const mark of marks) {
            const d = mark.s - loc.s;
            if (d > 0 && Math.abs(guide.distance - d) <= 12 && guide.brake && !mark.warning) {
              mark.warning = round(d);
              mark.kmh = round(v.speedKmh);
              mark.target = guide.targetKmh;
            }
            if (mark.warning && d > 0 && u.brake > 0.05 && !mark.braking) mark.braking = round(d);
            if (d <= 0 && !mark.actual) mark.actual = round(v.speedKmh);
          }
      }
      sim.step(input);
      clock.tick(v);
      count++;
      const sample = recorder.tick(v, clock);
      if (sample) ghost = hash((replay ? old.ghost.encodeGhost : encodeGhost)(sample, key));
      const { position: p, rotation: q } = v;
      pose.set([p.x, p.y, p.z, q.x, q.y, q.z, q.w]);
      path.update(pose);
      if (Math.abs(loc.lateral) > loc.width) off++;
      maxSide = Math.max(maxSide, Math.abs(loc.lateral) / loc.width);
      if (clock.fault || v.totalCollisions)
        throw Error([key, pace, clock.fault, v.totalCollisions, loc.s, v.speedKmh].join(' '));
    }
    assert(ghost && clock.valid === 1 && off === 0 && clock.best);
    const result = {
      ticks: count,
      key,
      time: clock.last,
      off,
      maxSide: round(maxSide),
      hits: v.totalCollisions,
      inputs: hash(new Uint8Array(tape.buffer, 0, count * 24)),
      path: path.digest('hex'),
      lap: hash(JSON.stringify(clock.best)),
      ghost,
    };
    return { marks, result };
  } finally {
    sim.dispose();
  }
}

const tracks = [readTrack('gp'), readTrack('south')];
const tape = new Float64Array(3 * 120 * 420);
const rows = [];
for (const track of tracks) {
  const specs = models.map((model) => ({
    model,
    setup: parseSetup({ id: track.id, group: 'legends', car: model, legend: model }),
    assists: STOCK_ASSISTS,
  }));
  for (const model of ['ff_compact', 'fr_grand', 'awd_rally'] as const)
    specs.push({
      model,
      setup: parseSetup({
        id: track.id,
        car: model,
        mode: model === 'fr_grand' ? 'Comfort' : 'Sport',
        parts: { suspension: 1, tires: 2, brakes: 2, turbo: 1 },
      }),
      assists: { response: 85, countersteer: 90, stability: 100 },
    });
  for (const { model, setup, assists } of specs)
    for (const pace of guidePaces) {
      const { marks, result } = await drive(track, setup, assists, pace, tape, false);
      const repeat = await drive(track, setup, assists, pace, tape, true);
      assert.deepEqual(repeat.result, result);
      console.log(
        track.id,
        model,
        pace,
        Math.round(result.time),
        result.maxSide,
        marks.map((m) => [m.warning, m.braking, m.target, m.actual].join('/')).join(' '),
      );
      rows.push({
        id: track.id,
        model,
        parts: setup.parts,
        assists,
        mode: setup.mode,
        pace,
        marks,
        result,
        before: repeat.result,
      });
    }
}
writeFileSync(
  output + '/guide-laps.json',
  JSON.stringify({ revision: sourceRevision(), seed, rows }),
);
