import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { HeadlessSimulation } from '../../src/core';
import { CircuitDriver } from '../../src/core/competition/driver';
import { guideProfile } from '../../src/data/guide-profile';
import { STOCK_ASSISTS } from '../../src/shared/driver-settings';
import { CornerGuide } from '../../src/shared/circuit/guide';
import { LapClock } from '../../src/shared/circuit/timing';
import { circuitLayout, parseTrack, reverseRoute } from '../../src/shared/circuit/track';
import { TurnSample } from './turn';

mkdirSync('artifacts/mountain', { recursive: true });
const results = [];
const down = parseTrack(JSON.parse(readFileSync('public/circuits/haruna.json', 'utf8')), 'haruna');
const training = process.argv.includes('--train'),
  seed = training ? 71 : 41001;
for (const track of [down, reverseRoute(down)])
  for (const presetId of ['ff_compact', 'awd_rally'] as const) {
    if (!training && process.argv[2] && process.argv[2] !== track.direction) continue;
    const start = 10;
    const sim = await HeadlessSimulation.create({
      layout: circuitLayout(track, start),
      seed,
      presetId,
      drivingMode: 'Sport',
    });
    try {
      const spec = sim.getPreset(),
        state = sim.getSnapshot(),
        clock = new LapClock(track, start);
      const cars = [{ spec, state, loc: clock.loc }];
      const guide = new CornerGuide(
        track,
        true,
        guideProfile(spec, 'Sport', STOCK_ASSISTS),
        'safe',
      );
      const driver = new CircuitDriver(track, seed, 1, undefined, spec);
      const turn = new TurnSample(track);
      let max = 0,
        advised = 0,
        brake = 0;
      for (let i = 0; i < 150000 && !clock.finished; i++) {
        if (training && clock.loc.s >= (track.direction === 'forward' ? 6800 : 1700)) break;
        const input = driver.drive(cars, 0);
        guide.update(clock.loc, state.speedMs);
        if (
          Math.abs(clock.loc.s - turn.apex) < 80 &&
          guide.direction &&
          Math.abs(clock.loc.s + guide.distance - turn.apex) < 20
        ) {
          advised = guide.targetKmh;
          if (guide.brake) brake++;
        }
        turn.read(clock.loc.s, state.speedKmh, input.brake, clock.loc.lateral);
        sim.step(input);
        clock.tick(state);
        max = Math.max(max, Math.abs(clock.loc.lateral));
        assert(
          !state.totalCollisions &&
            !state.penalty &&
            !clock.fault &&
            !sim.getPoseRevision() &&
            Number.isFinite(state.speedKmh),
          [
            presetId,
            seed,
            track.direction,
            state.tick,
            clock.loc.s,
            clock.fault,
            state.penalty,
            max,
          ].join('/'),
        );
      }
      console.log(presetId, track.direction, clock.valid, clock.last, max, advised, brake, turn);
      if (training) continue;
      results.push({
        presetId,
        direction: track.direction,
        time: clock.last,
        max,
        advised,
        brakingHints: brake,
        ...turn,
      });
      writeFileSync('artifacts/mountain/pace.json', JSON.stringify(results, null, 2) + '\n');
      assert.equal(clock.valid, 1);
      assert(advised && Number.isFinite(turn.brake) && Number.isFinite(turn.exit));
      assert(Math.abs(turn.minimum - advised) < 6);
      guide.update(clock.loc, state.speedMs);
      assert.equal(guide.direction, 0);
    } finally {
      sim.dispose();
    }
  }
