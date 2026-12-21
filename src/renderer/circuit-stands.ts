import { SeededRng } from '../shared/math';
import type { Station } from '../shared/circuit/track';
import type { MeshBatch } from './mesh-batch';
import { offset } from './circuit-location';

const jackets = [
  0x292e33, 0x373c48, 0x5f686b, 0x314e6c, 0x711f1e, 0x874c2f, 0x902e2f, 0xcb3822, 0xd1c8ab,
  0xdfded9, 0xd7ac4d, 0x3e6658, 0x226894, 0x14233b,
];
const faces = [0xac6f4a, 0x99694f, 0xd09f76, 0x644331, 0xb78d69];
const hats = [0x131b22, 0x33251d, 0x422717, 0xbda080, 0xa1a39e, 0xb12818, 0x1c405f];

// Small seated groups have a front, shoulders, side profiles and caps so the
// inside rows read differently from the outside of the next turn.
export function grandstand(batch: MeshBatch, historic = false) {
  const rng = new SeededRng(historic ? 53503 : 70831);
  const fabric = historic
    ? [
        0x263745, 0x7a4531, 0x416451, 0xbc8e48, 0x313038, 0xdcd3b2, 0xc2b298, 0x5a5661, 0x91392a,
        0xa5b0a7,
      ]
    : jackets;
  const choose = (swatches: number[]) => swatches[Math.floor(rng.next() * swatches.length)]!;
  return (p: Station, row: number, section: number, height: number) => {
    if (section % 6 === 0) return;
    const occupancy = (historic ? 0.43 : 0.38) + 0.27 * Math.sin(0.47 * section + row * 0.27);
    let group = false;
    for (let col = 0; col < 10; col++) {
      if (!group || rng.next() > 0.68) group = rng.next() < occupancy;
      if (!group) continue;
      const coat = choose(fabric),
        face = choose(faces),
        hat = choose(hats);
      const scale = rng.range(0.86, 1.06);
      const x = (historic ? 15.97 : 21.98) + row,
        z = -2.88 + col * 0.64;
      const yaw = rng.range(-0.2, 0.61),
        tilt = rng.range(-0.125, 0.09);
      const point = (a: number, y: number, d: number) =>
        offset(
          p,
          x + scale * (a * Math.cos(yaw) + d * Math.sin(yaw) + tilt * y),
          height + 0.39 + y * scale,
          z + scale * (d * Math.cos(yaw) - a * Math.sin(yaw)),
        );
      for (const s of [-1, 1]) {
        batch.quad(
          coat,
          point(-0.14, 0, s * 0.15),
          point(-0.158, 0.52, s * 0.22),
          point(0.124, 0.49, s * 0.22),
          point(0.09, 0, s * 0.16),
        );
        batch.quad(
          hat,
          point(-0.091, 0.6, s * 0.09),
          point(-0.088, 0.784, s * 0.075),
          point(0.084, 0.777, s * 0.074),
          point(0.088, 0.561, s * 0.095),
        );
        batch.quad(
          coat,
          point(-0.12, 0.47, s * 0.226),
          point(-0.23, 0.42, s * 0.22),
          point(-0.306, 0.13, s * 0.18),
          point(-0.164, 0.13, s * 0.185),
        );
      }
      batch.quad(
        0x262934,
        point(-0.13, 0, -0.18),
        point(-0.47, 0.095, -0.18),
        point(-0.47, 0.095, 0.18),
        point(-0.13, 0, 0.18),
      );
      batch.quad(
        coat,
        point(-0.16, 0, -0.17),
        point(-0.162, 0.54, -0.216),
        point(-0.162, 0.54, 0.216),
        point(-0.16, 0, 0.17),
      );
      batch.quad(
        coat,
        point(-0.162, 0.54, -0.216),
        point(0.104, 0.595, -0.112),
        point(0.104, 0.595, 0.112),
        point(-0.162, 0.54, 0.216),
      );
      batch.quad(
        face,
        point(-0.099, 0.557, -0.084),
        point(-0.111, 0.756, -0.1),
        point(-0.111, 0.756, 0.1),
        point(-0.099, 0.557, 0.084),
      );
      batch.quad(
        hat,
        point(-0.151, 0.737, -0.1),
        point(0.09, 0.791, -0.083),
        point(0.09, 0.791, 0.083),
        point(-0.151, 0.737, 0.1),
      );
    }
  };
}
