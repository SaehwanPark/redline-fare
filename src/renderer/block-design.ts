import { SeededRng } from '../shared/math';
import {
  findNearestEdge,
  type BuildingBlockDef,
  type DistrictTag,
  type RoadGraph,
} from '../shared/road-graph';
import { Color } from 'three';

export const plinth = { depth: 2.8, height: 0.24 };

export interface BlockDesign extends BuildingBlockDef {
  readonly district: DistrictTag;
  readonly seed: number;
  readonly brick: boolean;
  readonly curtain: boolean;
  readonly spacing: number;
  readonly frame: number;
}

// Keep shop edges on the ground-floor window grid. Assign districts at build
// time, since the city pack labels road segments but not individual buildings.
export function designBlocks(graph: RoadGraph): BlockDesign[] {
  const tint = new Color();
  return graph.buildings.map((b, i) => {
    const near = findNearestEdge(graph, b.centerX, b.centerZ);
    const district = graph.edges[near.edgeIndex]?.district ?? 'center_city';
    tint.setHex(b.colorHex);
    const brick = tint.r > tint.b * 1.42;
    const curtain = !brick && b.heightM > 42 && i % 3 === 0;
    const seed = 391 * (i + 1);
    const rng = new SeededRng(seed);
    const base = curtain ? 2.42 : district === 'old_city' ? 2.66 : brick ? 2.85 : 3.48;
    const frame = district === 'old_city' ? 0 : district === 'parkway' ? 1 : 2;
    return {
      ...b,
      district,
      brick,
      curtain,
      seed,
      spacing: base * rng.range(0.94, 1.09),
      frame: rng.next() < 0.56 ? frame : (frame + (i % 2) + 1) % 3,
    };
  });
}

export function windowCount(b: BlockDesign, length: number) {
  return Math.max(1, Math.round(length / b.spacing));
}

interface Shop {
  readonly offset: number;
  readonly width: number;
  readonly awning: boolean;
  readonly door: number;
  readonly sign: number;
}

export function shopBays(b: BlockDesign, side: number, signCount: number) {
  const half = side % 2 === 0 ? b.halfWidthX : b.halfLengthZ;
  const length = 2 * half;
  const columns = windowCount(b, length);
  const step = length / columns;
  const rng = new SeededRng(b.seed + side * 89);
  const shops: Shop[] = [];
  const compact = b.district === 'old_city';
  const shade = compact ? 0.72 : b.district === 'parkway' ? 0.38 : 0.54;
  const min = Math.max(2, Math.ceil(4.9 / step));
  for (let start = 0; start < columns;) {
    const remaining = columns - start;
    const slots = min + Math.floor(rng.next() * (compact ? 2 : 3));
    const count = remaining - slots < min ? remaining : slots;
    const prev = shops.at(-1);
    const repeat = prev && shops.at(-2)?.awning === prev.awning;
    const awning = repeat ? !prev.awning : rng.next() < shade;
    const sign = Math.floor(rng.next() * signCount);
    const door = count <= 2 ? 0 : (Math.floor(rng.next() * 3) - 1) * (count - 1) * 0.5 * step;
    shops.push({
      width: count * step,
      offset: (start + count / 2) * step - half,
      sign: sign === prev?.sign ? (sign + 1) % signCount : sign,
      door,
      awning,
    });
    start += count;
  }
  return shops;
}
