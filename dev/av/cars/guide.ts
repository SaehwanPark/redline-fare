// Read the same guides that move the wheels in the game. Do not bake a
// different wheelbase, rolling radius or steering lock into a mesh.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { isCar, carId } from '../../../src/shared/fleet';
import { mountainPreset } from '../../../src/shared/mountain-cars';
import {
  wheelHalfTrack,
  wheelMount,
  wheelRadius,
  tyreWidthScale,
} from '../../../src/shared/presets';
import { NearChase } from '../../../src/renderer/near-chase';
import { cabinLayout } from '../../../src/renderer/cabin-layout';

const [, , id, dest] = process.argv;
assert(isCar(id) && dest);
const p = mountainPreset(id);
assert.equal(carId(p), id);
const seat = cabinLayout(p);
const suspension = p.suspension;
const compression = (p.massKg * 9.81) / (4 * suspension.springRateNm);
const wheels = ['FL', 'FR', 'RL', 'RR'].map((label, i) => ({
  label,
  center: [
    (i % 2 === 0 ? -1 : 1) * wheelHalfTrack(p, i),
    wheelMount(p, i) - suspension.restLengthM + compression,
    i < 2 ? -p.frontAxleZM : p.rearAxleZM,
  ],
  radius: wheelRadius(p, i),
  width: tyreWidthScale(p, i) * 0.21,
}));
const ride = wheels[0]!.radius - wheels[0]!.center[1]!;
const lens = new NearChase(p);
lens.update(0, 1440 / 787, 0, false);
const spec = {
  id,
  steer: p.assist.lowSpeedMaxSteerDeg,
  wheels,
  halfLength: p.halfLengthM,
  halfWidth: p.halfWidthM,
  ride,
  height: seat.roof + ride,
  drop: seat.drop,
  rim: seat.rim,
  cameras: {
    Eye: [seat.x, seat.y, seat.z],
    Hood: [0, 0.615, 1.36 - p.halfLengthM],
    Chase: [0, lens.height, lens.distance],
  },
};
mkdirSync(dest, { recursive: true });
writeFileSync(join(dest, 'contract.json'), JSON.stringify(spec, null, 2) + '\n');
