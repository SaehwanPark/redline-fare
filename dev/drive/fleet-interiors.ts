import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { lab } from './lab';
import { courseProbe } from './map-circuit-probe';
import { launch, positionCabin, measure } from './cabin-tests';
import { fleet } from '../../src/shared/fleet';

const dir = 'artifacts/drive/60b';
mkdirSync(dir, { recursive: true });
const quick = process.argv.includes('--quick');
const bounds = process.argv.includes('--bounds');
const folder = '60b/' + (quick ? 'preview' : bounds ? 'limits' : 'fleet');
const rows = [];
const site = await lab([courseProbe]);
try {
  for (const gl of quick ? [false] : [false, true]) {
    for (const [index, car] of fleet.entries()) {
      if (quick && !['rr_classic', 'gc8', 'gt3', 'idr', 'one', 'evo'].includes(car)) continue;
      const en = !!(index % 2) !== gl;
      const page = await site.open(gl, en);
      try {
        await launch(page, 'gp', car);
        const state = await page.evaluate(() => {
          const h = window.driveHooks,
            v = h.sim.getSnapshot(),
            { pilot, clock } = window.courseProbe;
          const field = [{ spec: h.sim.getPreset(), loc: clock.loc, state: v }];
          for (let i = 0; i < 2020; i++) window.driveStep(pilot.drive(field, 0));
          return {
            tick: v.tick,
            speed: v.speedKmh,
            gear: v.gear,
            rpm: v.engineRpm,
            motor: v.track?.electric?.motorRpm,
            cylinders: v.track?.cylinders,
            position: { ...v.position },
            rotation: { ...v.rotation },
          };
        });
        assert.equal(state.tick, 2020);
        console.log(car, gl ? 'gl' : 'gpu', Math.round(state.speed), state.gear, state.cylinders);
        for (const width of quick ? [1440] : bounds ? [1920] : [800, 1440, 1920])
          for (const night of [false, true]) {
            const fov = bounds ? (night ? 78 : 54) : 64;
            await positionCabin(page, width, night, 'cockpit', fov);
            const stem = [car, gl ? 'gl' : 'gpu', width, night ? 'night' : 'day'].join('-');
            const sample = await measure(page, folder, stem);
            assert.equal(sample.reading.fov, fov);
            const c = sample.reading.cabin!;
            assert.equal(c.layout.id, car);
            assert.equal(c.layout.electric, car === 'idr');
            assert.equal(c.light > 0.9, night);
            assert.equal(c.speed, Math.round(state.speed));
            assert.equal(c.rpm, Math.round(car === 'idr' ? state.motor! : state.rpm));
            assert.equal(c.gear, car === 'idr' ? 12 : state.gear);
            rows.push({ ...sample, state, car, en, night });
          }
      } finally {
        await page.close();
      }
    }
  }
  writeFileSync('artifacts/drive/' + folder + '.json.gz', gzipSync(JSON.stringify(rows)));
  console.log('Cabins', rows.length);
} finally {
  await site.close();
}
