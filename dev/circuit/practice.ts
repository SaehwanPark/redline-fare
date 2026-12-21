import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { HeadlessSimulation } from '../../src/core/simulation';
import { courses } from '../../src/shared/circuit/setup';
import { PracticeTimer, sections } from '../../src/shared/circuit/practice';
import { parseTrack, circuitLayout } from '../../src/shared/circuit/track';
import { LapClock } from '../../src/shared/circuit/timing';
import { VEHICLE_PRESET_ORDER } from '../../src/shared/presets';
import maps from '../../src/data/generated/circuit-index.json';
import { Driver } from './driver';

const evidence = [];
const cars = process.argv.includes('--all')
  ? VEHICLE_PRESET_ORDER
  : (['ff_compact', 'rr_classic'] as const);
for (const { id } of courses) {
  const track = parseTrack(JSON.parse(readFileSync('public/circuits/' + id + '.json', 'utf8')), id);
  assert.deepEqual(
    track.sectors.map((i) => track.points[i]!.s),
    maps[id].sectors,
  );
  for (const section of sections(id, maps[id])) {
    for (const car of cars) {
      const start = new PracticeTimer(track, section).start;
      const sim = await HeadlessSimulation.create({
        layout: circuitLayout(track, start),
        presetId: car,
        drivingMode: 'Sport',
        seed: 71,
      });
      try {
        const v = sim.getSnapshot();
        const driver = new Driver(track, sim.getPreset(), 71);
        function run() {
          const c = new LapClock(track, start),
            p = new PracticeTimer(track, section);
          assert.equal(v.tick + v.speedMs + Math.abs(v.steeringAngleRad), 0);
          assert(p.remaining >= 180 && p.remaining < 184);
          for (let tick = 0; tick < (p.length + 200) * 30 && !p.done; tick++) {
            sim.step(driver.drive(v, c.loc));
            if (tick === 0) assert.equal(v.groundedWheels, 4, id + ' ' + section.name + ' ' + car);
            c.tick(v);
            p.advance(v.tick, c.loc.s, v.speedKmh, c.fault);
          }
          assert(
            p.done && !p.fault && !v.totalCollisions,
            [id, car, p.section.name, p.fault, v.tick].join(' '),
          );
          assert(p.minimum > 0 && p.minimum <= Math.min(p.entry, p.exit));
          return { ticks: v.tick, entry: p.entry, min: p.minimum, exit: p.exit, time: p.elapsed };
        }
        sim.reset();
        const first = run();
        sim.reset();
        const second = run();
        assert.deepEqual(
          second,
          first,
          id + ' ' + car + ' ' + section.name + ' ' + JSON.stringify({ first, second }),
        );
        evidence.push({ id, car, section: section.name, ...first });
      } finally {
        sim.dispose();
      }
    }
  }
  console.log(id, evidence.length);
}
mkdirSync('artifacts/circuits', { recursive: true });
writeFileSync('artifacts/circuits/practice.json', JSON.stringify(evidence, null, 2));
