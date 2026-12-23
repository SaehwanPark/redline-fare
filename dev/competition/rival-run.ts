import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { HeadlessSimulation } from '../../src/core';
import { Battle, battleGrid } from '../../src/core/competition/battle';
import { CircuitDriver, brakingPlan } from '../../src/core/competition/driver';
import { battleRoutes } from '../../src/shared/circuit/battle';
import { rivalDuel, challengeResult, rivals } from '../../src/shared/circuit/rivals';
import { circuitLayout } from '../../src/shared/circuit/track';
import { circuitPreset } from '../../src/shared/circuit/setup';
import { eventSetup } from '../../src/shared/circuit/events';
import index from '../../src/data/generated/circuit-index.json';
import { readTrack } from '../legends/run';

export async function rivalMatch(rival: number, leader: 0 | 1, seed: number) {
  const { model, id, style } = rivals[rival]!;
  const config = rivalDuel(rival, leader);
  const track = readTrack(id);
  const spec = circuitPreset(eventSetup(id, model));
  const section = battleRoutes(id, index[id])[config.route]!;
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, battleGrid(track, section)),
    drivingMode: 'Sport',
    seed,
  });
  sim.loadPreset(spec, true);
  const game = new Battle(sim, track, section, spec, 'Sport', config, seed);
  const { field, progress, judge } = game;
  const a = field.cars[0]!,
    b = field.cars[1]!;
  assert.deepEqual(b.driver.style, style);
  assert.equal(a.spec, b.spec);
  const ordinary = brakingPlan(track, 5.1, 4.5);
  function run(win: boolean, tape?: Float64Array) {
    game.restart();
    const pilot = new CircuitDriver(track, seed, 1.13);
    pilot.reset(leader === 1);
    const axes = tape ?? new Float64Array(3 * 120 * 1100);
    const path = createHash('sha256');
    const row = new Float64Array(12);
    let i = 0,
      hits = 0,
      maxStop = 0,
      stop = 0,
      strength = 0,
      sample = 0,
      fast = 0,
      gates = 0;
    const marks: number[][] = [],
      contacts: number[][] = [],
      rounds: number[][] = [];
    while (!judge.over && i < axes.length) {
      const u = pilot.input;
      if (tape) {
        u.throttle = axes[i]!;
        u.brake = axes[i + 1]!;
        u.steer = axes[i + 2]!;
      } else {
        if (win) pilot.drive(field.cars, 0);
        else pilot.roll(a, 12);
        axes[i] = u.throttle;
        axes[i + 1] = u.brake;
        axes[i + 2] = u.steer;
      }
      i += 3;
      const rolling = !judge.started;
      const j = b.loc.index,
        v = b.state.speedMs,
        pedal = b.driver.input.throttle;
      const limit = Math.min(ordinary[j]!, ordinary[(j + 1) % ordinary.length]!);
      const before = judge.round;
      game.step(u);
      if (judge.round !== before) {
        pilot.reset(judge.leader === 1);
        gates = 0;
      }
      if (judge.decision === 'swap' || judge.decision === 'both') {
        if (rounds.at(-1)?.[0] !== judge.round)
          rounds.push([judge.round, game.ticks, judge.leader]);
        continue;
      }
      for (const [slot, c] of field.cars.entries()) {
        assert(Number.isFinite(c.loc.s + c.loc.height + c.state.speedMs));
        const at = 6 * slot;
        row[at] = c.loc.s;
        row[at + 1] = c.loc.lateral;
        row[at + 2] = c.state.speedMs;
        row[at + 3] = c.contact.mask;
        row[at + 4] = progress[slot]!.distance;
        row[at + 5] = progress[slot]!.gate;
      }
      path.update(row);
      if (a.contact.began)
        contacts.push([judge.round, game.ticks, a.contact.began, b.contact.began]);
      const count = progress[0]!.gate + progress[1]!.gate;
      if (gates !== count) {
        marks.push([judge.round, game.ticks, progress[0]!.gate, progress[1]!.gate]);
        gates = count;
      }
      stop = a.state.speedMs < 0.5 && b.state.speedMs < 0.5 ? stop + 1 : 0;
      maxStop = Math.max(stop, maxStop);
      if (rolling) continue;
      fast = Math.max(fast, v);
      const { brake, throttle } = b.driver.input;
      let action = 0;
      switch (style.specialty) {
        case 'brake':
          if (brake > 0.2 && v > limit + 0.5) action = v - limit;
          break;
        case 'corner':
          if (limit < 32 && Math.abs(b.state.yawRateRadS) > 0.1 && v > limit + 0.3)
            action = v - limit;
          break;
        case 'defend':
          if (b.driver.tactic === 'defend' && Math.abs(b.loc.lateral) > 0.7)
            action = Math.abs(b.loc.lateral);
          break;
        case 'speed':
          if (v > 78 && throttle > 0) action = v;
          break;
        case 'steady':
          if (Math.abs(throttle - pedal - 0.02) < 1e-8 && throttle < 0.93)
            action = throttle - pedal;
          break;
      }
      if (action > 0) {
        hits++;
        if (action > strength) {
          strength = action;
          sample = i / 3;
        }
      }
    }
    const controls = axes.subarray(0, i);
    assert.equal(sim.getPoseRevision(), 0);
    assert(maxStop < 1200);
    const result = judge.over ? challengeResult(judge) : null;
    const report = {
      id,
      model,
      style,
      seed,
      leader,
      rival,
      win,
      result,
      ticks: i / 3,
      hits,
      sample,
      strength,
      fast,
      marks,
      contacts,
      rounds,
      maxStop,
      finish: progress.map((p) => p.finish),
      held: judge.held,
      history: path.digest('hex'),
      input: createHash('sha256').update(controls).digest('hex'),
    };
    return { controls, report };
  }
  return { run, dispose: () => sim.dispose() };
}
