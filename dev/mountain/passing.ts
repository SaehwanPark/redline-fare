import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HeadlessSimulation } from '../../src/core';
import { CircuitField } from '../../src/core/competition/field';
import { GateProgress } from '../../src/core/competition/progress';
import { BattleJudge, defaultBattle } from '../../src/shared/circuit/battle';
import { circuitLayout, parseTrack, reverseRoute } from '../../src/shared/circuit/track';
import { VEHICLE_PRESETS } from '../../src/shared/presets';

const down = parseTrack(JSON.parse(readFileSync('public/circuits/haruna.json', 'utf8')), 'haruna');
const seed = process.argv.includes('--train') ? 71 : 41001;
for (const track of [down, reverseRoute(down)])
  for (const narrow of [true, false]) {
    const up = track.direction === 'reverse';
    const leader = up === narrow ? 0 : 1;
    const start = up ? track.points.length - (narrow ? 845 : 395) : narrow ? 767 : 117;
    const sim = await HeadlessSimulation.create({
      layout: circuitLayout(track, start),
      presetId: !narrow && leader === 1 ? 'awd_rally' : 'ff_compact',
      seed,
      drivingMode: 'Sport',
    });
    try {
      const entries = [0, 1].map((i) => ({
        preset: !narrow && i !== leader ? VEHICLE_PRESETS.awd_rally : VEHICLE_PRESETS.ff_compact,
        mode: 'Sport' as const,
        start: start + (i === leader ? 6 : 0),
        lateral: i === leader ? -0.55 : 0,
        speed: i === leader ? 12 : narrow ? 16 : 24,
      }));
      const field = new CircuitField(sim, track, entries, seed);
      const a = field.cars[leader]!,
        b = field.cars[1 - leader]!;
      const gate = track.points[start + 1]!.s;
      const progress = field.cars.map((c) => {
        const p = new GateProgress(track, gate, 300);
        p.reset(c.loc.s);
        return p;
      });
      const judge = new BattleJudge(
        { ...defaultBattle, leader },
        a.spec.halfLengthM + b.spec.halfLengthM,
      );
      const tactics = new Set<string>();
      let max = 0;
      for (let tick = 1; tick <= (narrow ? 900 : 1050); tick++) {
        const player = field.cars[0]!;
        field.step(player.driver.drive(field.cars, 0));
        for (const [slot, car] of field.cars.entries()) {
          progress[slot]!.tick(tick, car);
          max = Math.max(max, Math.abs(car.loc.lateral) + car.spec.halfWidthM);
          assert(
            !car.state.totalCollisions &&
              max < 4 &&
              !progress[slot]!.fault &&
              car.state.speedMs > 1,
            [
              track.direction,
              narrow,
              tick,
              slot,
              max,
              car.state.speedMs,
              a.loc.s - b.loc.s,
              car.driver.tactic,
            ].join('/'),
          );
        }
        tactics.add(b.driver.tactic);
        judge.advance(tick, progress, !!a.contact.mask);
        if (!narrow && judge.validPass) break;
      }
      console.log(
        track.direction,
        narrow,
        leader,
        Array.from(tactics),
        b.loc.s - a.loc.s,
        judge.validPass,
        max,
      );
      if (narrow)
        assert(
          !tactics.has('attack') && tactics.has('follow') && !judge.validPass && b.loc.s < a.loc.s,
        );
      else assert(tactics.has('attack') && judge.validPass);
    } finally {
      sim.dispose();
    }
  }
