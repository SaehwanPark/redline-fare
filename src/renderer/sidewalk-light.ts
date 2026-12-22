import * as THREE from 'three';
import { hallProfile, sconces } from './hall-profile';
import type { LandmarkDef } from '../shared/city-pack';
import type { BuildingBlockDef } from '../shared/road-graph';
import { sidewalk } from '../shared/street-border';
import type { StreetLamp } from '../shared/street-layout';
import type { CurbDef } from '../shared/world-layout';
import { plinth } from './block-design';

const span = 11;
const reach = 20;
const lift = 0.007;
const outside = sidewalk.offset + sidewalk.width / 2 - sidewalk.poleOffset;

// Preserve some spill across the Old City setback and taper to zero by 20 m.
function radialOffset(x: number) {
  return Math.max(x / 32, (x - 12) / (reach - 12));
}

// Local +X points away from the carriageway and local Z follows the kerb.
// Use the real opening at either end of a slab to keep the light out of junctions.
function pavement(lamp: StreetLamp, curbs: readonly CurbDef[], c: number, s: number) {
  const [x, , z] = lamp.center;
  for (const curb of curbs) {
    const dx = curb.centerX - x,
      dz = curb.centerZ - z;
    const across = dx * c - dz * s;
    if (
      across > 0 ||
      across < -sidewalk.poleOffset ||
      Math.abs(Math.sin(curb.yawRad - lamp.yaw)) > 0.001
    )
      continue;
    const along = dx * s + dz * c;
    if (Math.abs(along) > curb.halfLengthZ) continue;
    return {
      start: Math.max(-span, along - curb.halfLengthZ),
      end: Math.min(span, along + curb.halfLengthZ),
      front: across - curb.halfWidthX,
      back: across + curb.halfWidthX,
      height: curb.heightM,
    };
  }
}

// Only a wall facing the lamp can carry the spill. Unaligned ramps and open
// parks retain their kerb wash without creating a floating rectangle in midair.
function facingShop(lamp: StreetLamp, blocks: readonly BuildingBlockDef[], c: number, s: number) {
  const [x, , z] = lamp.center;
  let best: { distance: number; start: number; end: number } | undefined;
  let distance = reach;
  for (const b of blocks) {
    const dx = b.centerX - x,
      dz = b.centerZ - z;
    const yaw = lamp.yaw - (b.yawRad ?? 0);
    if (Math.abs(Math.sin(2 * yaw)) > 0.0001) continue;
    const side = Math.abs(Math.cos(yaw)) > 0.5;
    const d = dx * c - dz * s - (side ? b.halfWidthX : b.halfLengthZ);
    if (d < plinth.depth + outside || d >= distance) continue;
    const along = dx * s + dz * c;
    const half = side ? b.halfLengthZ : b.halfWidthX;
    if (Math.abs(along) > half) continue;
    best = { distance: d, start: along - half, end: along + half };
    distance = d;
  }
  return best;
}

/** One static ribbon mesh, sharing the asphalt lamp's radial falloff. Fold it
 * over the kerb, the footway, and the plinth up to the height of the shop sign.
 * Reaching the outer UV of the texture gives a soft zero at each upper edge. */
export function sidewalkLight(
  lamps: readonly StreetLamp[],
  curbs: readonly CurbDef[],
  blocks: readonly BuildingBlockDef[],
  starts?: number[],
  landmarks?: readonly LandmarkDef[],
) {
  const positions: number[] = [],
    uvs: number[] = [],
    indices: number[] = [];
  for (const lamp of lamps) {
    starts?.push(indices.length);
    if (lamp.district === 'highway') continue;
    const [x, , z] = lamp.center;
    const c = Math.cos(lamp.yaw),
      s = Math.sin(lamp.yaw);
    const walk = pavement(lamp, curbs, c, s);
    if (!walk) continue;
    const shop = facingShop(lamp, blocks, c, s);
    let start = walk.start,
      end = walk.end;
    let previous = -1;
    function fold(across: number, y: number, fade = radialOffset(across)) {
      const i = positions.length / 3;
      for (const along of [start, end]) {
        positions.push(x + c * across + s * along, y, z - s * across + c * along);
        uvs.push(0.5 + 0.5 * fade, 0.5 + (0.5 * along) / span);
      }
      if (previous >= 0) indices.push(previous, previous + 1, i + 1, previous, i + 1, i);
      previous = i;
    }
    fold(walk.front - lift, 0, 0.32);
    fold(walk.front - lift, walk.height + lift, 0.28);
    fold(walk.back, walk.height + lift, 0.22);
    fold(walk.back, sidewalk.height + lift, 0.16);
    if (!shop) {
      fold(outside * 0.6, sidewalk.height + lift);
      fold(outside, sidewalk.height + lift, 1);
      continue;
    }
    fold(outside, sidewalk.height + lift);
    const d = shop.distance,
      step = d - plinth.depth;
    previous = -1;
    start = Math.max(walk.start, shop.start - plinth.depth);
    end = Math.min(walk.end, shop.end + plinth.depth);
    fold(outside, lift);
    fold(step - lift, lift);
    fold(step - lift, plinth.height + lift);
    fold(d - lift, plinth.height + lift);
    previous = -1;
    start = Math.max(walk.start, shop.start);
    end = Math.min(walk.end, shop.end);
    fold(d - lift, plinth.height + lift);
    fold(d - lift, 1.34, Math.min(1, radialOffset(d) + 0.02));
    fold(d - lift, 3.1, 1);
  }
  starts?.push(indices.length);
  // Sconces are permanent. Append their footprints outside all collapsible
  // lamp ranges so a downed roadside pole cannot extinguish a doorway.
  for (const lm of landmarks ?? []) {
    if (lm.kind !== 'independence_hall' && lm.kind !== 'city_hall') continue;
    for (let side = 0; side < 4; side++) {
      const angle = lm.yawRad + (side * Math.PI) / 2;
      const c = Math.cos(angle),
        s = Math.sin(angle);
      const { radius, d } = hallProfile(lm, side % 2 === 1);
      sconces(radius, (x) => {
        const k = positions.length / 3;
        for (const v of [0, 1])
          for (const u of [0, 1]) {
            const a = x + (u - 0.5) * 8.18,
              b = d + v * 5.18;
            positions.push(lm.x + c * a + s * b, lift, lm.z + c * b - s * a);
            uvs.push(u, 0.5 + v * 0.5);
          }
        indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
      });
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}
