// The contract is read from the game. Never infer physics from exported art.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { straight } from '../../legends/straight';
import { mountainPreset } from '../../../src/shared/mountain-cars';
import { wheelHalfTrack, wheelMount, wheelRadius } from '../../../src/shared/presets';
import { cabinLayout } from '../../../src/renderer/cabin-layout';
import { buildCoachwork } from '../../../src/renderer/vehicle-coachwork';
import { chaseProfile } from '../../../src/renderer/chase-profile';

const root = process.argv[2] ?? 'artifacts/av/64a';
mkdirSync(root, { recursive: true });
const p = mountainPreset('fr_coupe');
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
}));
const road = straight(true).points.slice(420, 429);
const spec = {
  id: seat.id,
  steer: p.assist.lowSpeedMaxSteerDeg,
  wheels,
  halfLength: p.halfLengthM,
  halfWidth: p.halfWidthM,
  roof: seat.roof,
  cameras: {
    Eye: [seat.x, seat.y, seat.z],
    Hood: [0, 0.615, 1.36 - p.halfLengthM],
    Chase: [0, 2.7, chaseProfile.nearDistance],
  },
  road: road.map((s) => [s.x - road[0]!.x, s.y - road[0]!.y, s.z - road[0]!.z, s.left, s.right]),
};
writeFileSync(join(root, 'contract.json'), JSON.stringify(spec, null, 2) + '\n');
const layers = Object.entries(buildCoachwork(p)).map(([key, b]) => {
  const geometry = b.build();
  const vertices = Array.from(geometry.getAttribute('position').array);
  geometry.dispose();
  return [key, vertices];
});
writeFileSync(join(root, 'legacy.json'), JSON.stringify(Object.fromEntries(layers)));
