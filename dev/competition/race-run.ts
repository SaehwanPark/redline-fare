import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { HeadlessSimulation } from '../../src/core';
import { CircuitDriver } from '../../src/core/competition/driver';
import { Race } from '../../src/core/competition/race';
import type { Entry } from '../../src/core/competition/field';
import { circuitLayout, type Track } from '../../src/shared/circuit/track';

export interface RaceCase {
  track: Track;
  entries: Entry[];
  laps: number;
  seed: number;
  useCarProfile?: boolean;
}
const hash = (view: Float64Array) => createHash('sha256').update(view).digest('hex');
export async function runRace(
  { track, entries, laps, seed, useCarProfile }: RaceCase,
  tape?: Float64Array,
) {
  const grid = entries[0]!;
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, grid.start),
    presetId: grid.preset.id,
    drivingMode: grid.mode,
    seed,
  });
  try {
    sim.loadPreset(grid.preset, true);
    const race = new Race(sim, track, entries, laps, seed);
    const { field, progress, board } = race;
    // Treat the recording pilot as an external input device. The game's
    // driver must take over on the same first tick during replay.
    const pilot = new CircuitDriver(
      track,
      seed,
      grid.pace,
      grid.style,
      useCarProfile ? grid.preset : undefined,
    );
    const size = entries.length;
    let clearance = Infinity;
    for (const [i, c] of field.cars.entries())
      for (let j = 0; j < i; j++) {
        const d = field.cars[j]!,
          a = c.state.position,
          b = d.state.position;
        const room =
          Math.hypot(a.x - b.x, a.z - b.z) -
          Math.hypot(c.spec.halfLengthM, c.spec.halfWidthM) -
          Math.hypot(d.spec.halfLengthM, d.spec.halfWidthM);
        clearance = Math.min(clearance, room);
      }
    assert(clearance > 0);
    const input = pilot.input;
    input.throttle = input.steer = 1;
    const rolling = !!grid.speed;
    for (let i = 0; i < 360; i++) {
      race.step(input);
      if (rolling)
        for (const c of field.cars) {
          assert(c.loc.s > track.length - 250);
          assert.equal(c.contact.mask, 0);
        }
    }
    assert.equal(race.countdown, 0);
    for (const c of field.cars) {
      assert.equal(c.state.tick, rolling ? 360 : 0);
      if (rolling) assert(Math.abs(c.state.speedMs - grid.speed!) < 1);
    }
    const launch = field.cars.map((c) => [c.loc.s, c.state.speedMs]);
    const axes = tape ?? new Float64Array(3 * 120 * Math.ceil((laps * track.length) / 8 + 90));
    const gates: number[][] = [],
      ranks: number[][] = [],
      contacts: number[][] = [];
    const previous = field.cars.map((c) => c.loc.s);
    const lines = entries.map((): number[] => []);
    const energy = entries.map((): number[][] => []);
    const lastRank = new Uint8Array(size);
    const lastGate = new Uint32Array(size);
    const history = createHash('sha256'),
      row = new Float64Array(7 * size);
    const queues = new Uint16Array(size * size);
    let maxStop = 0,
      i = 0;
    while (!race.over && i < axes.length) {
      if (!tape) {
        if (!race.results) pilot.drive(field.cars, 0);
        else input.throttle = input.brake = input.steer = 0;
        axes[i] = input.throttle;
        axes[i + 1] = input.brake;
        axes[i + 2] = input.steer;
      } else {
        input.throttle = axes[i]!;
        input.brake = axes[i + 1]!;
        input.steer = axes[i + 2]!;
      }
      i += 3;
      race.step(input);
      const tick = race.ticks;
      let changed = false;
      for (let j = 0; j < size; j++) {
        const c = field.cars[j]!,
          p = progress[j]!,
          v = c.state;
        if (!Number.isFinite(v.speedMs + v.position.y + p.distance + c.loc.s) || p.fault) {
          throw Error(
            JSON.stringify({
              id: track.id,
              seed,
              j,
              tick,
              model: c.spec.name,
              tactic: c.driver.tactic,
              s: c.loc.s,
              offset: c.loc.lateral,
              fault: p.fault,
              gate: p.gate,
              contacts: contacts.slice(-3),
            }),
          );
        }
        const k = j * 7;
        row[k] = v.position.x;
        row[k + 1] = v.position.y;
        row[k + 2] = v.position.z;
        row[k + 3] = p.distance;
        row[k + 4] = v.speedMs;
        row[k + 5] = c.contact.mask;
        row[k + 6] = board.rank[j]!;
        if (c.contact.began) contacts.push([tick, j, c.contact.began]);
        if (lastRank[j] !== board.rank[j]) {
          lastRank[j] = board.rank[j]!;
          changed = true;
        }
        if (lastGate[j] !== p.gate) {
          assert.equal(p.gate, lastGate[j]! + 1);
          gates.push([tick, j, p.gate]);
          lastGate[j] = p.gate;
        }
        const e = v.track?.electric;
        if (e) {
          const expected = e.capacityKWh - e.deliveredKWh + e.recoveredKWh - e.lossesKWh;
          if (
            Math.abs(e.energyKWh - expected) > 1e-6 ||
            !(e.energyKWh >= 0 && e.energyKWh <= e.capacityKWh)
          )
            throw Error('Energy balance ' + [e.energyKWh, expected]);
        }
        // Reconstruct a crossing solely from successive local distances,
        // independently of the accumulated distance, gate and lap counters.
        const a = previous[j]!,
          b = c.loc.s;
        previous[j] = b;
        if (a > track.length * 0.9 && b < track.length * 0.1 && lines[j]!.length <= laps) {
          const time = tick - b / (track.length - a + b);
          lines[j]!.push(time);
          if (e) energy[j]!.push([time, e.energyKWh, e.deliveredKWh, e.recoveredKWh, e.lossesKWh]);
          assert.equal(
            p.completed,
            lines[j]!.length - 1,
            JSON.stringify({
              tick,
              j,
              a,
              b,
              gate: p.gate,
              d: p.distance,
              diff: p.distance % track.length,
            }),
          );
          assert(Math.abs(p.lastLine - time) < 1e-5);
        }
        for (let m = 0; m < j; m++) {
          const other = field.cars[m]!.state,
            pos = j * size + m;
          const stuck =
            v.speedMs < 0.5 &&
            other.speedMs < 0.5 &&
            p.finish < 0 &&
            progress[m]!.finish < 0 &&
            Math.hypot(v.position.x - other.position.x, v.position.z - other.position.z) < 12;
          queues[pos] = stuck ? queues[pos]! + 1 : 0;
          maxStop = Math.max(maxStop, queues[pos]!);
          if (maxStop >= 1200) throw Error('Gridlock ' + [tick, m, j, c.loc.s]);
        }
      }
      if (changed) ranks.push([tick, ...board.rank]);
      history.update(row);
    }
    if (!race.over || board.pending !== 0)
      throw Error(
        'Timeout ' + field.cars.map((c) => [c.loc.s, c.state.speedMs, c.driver.tactic]).join('/'),
      );
    assert.equal(sim.getPoseRevision(), 0);
    const finish = lines.map((l) => l[laps]!);
    for (let j = 0; j < size; j++) {
      const p = progress[j]!,
        time = finish[j]!;
      assert.equal(lines[j]!.length, laps + 1);
      assert.equal(p.gate, track.gates.length * laps + 1);
      assert.equal(p.completed, laps);
      assert(Math.abs(time - p.finish) < 1e-5);
      assert.equal(board.rank[j], finish.filter((t) => t < time).length + 1);
    }
    const controls = axes.subarray(0, i);
    return {
      controls,
      report: {
        id: track.id,
        seed,
        laps,
        clearance,
        launch,
        ticks: race.ticks,
        lines,
        finish: progress.map((p) => p.finish),
        rank: [...board.rank],
        energy,
        gates,
        ranks,
        contacts,
        maxStop,
        input: hash(controls),
        history: history.digest('hex'),
      },
    };
  } finally {
    sim.dispose();
  }
}
