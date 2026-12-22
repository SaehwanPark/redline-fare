import type { RoadGraph } from '../shared/road-graph';
import { sidewalk, streets, type Placement } from '../shared/street-border';
import type { WorldLayout } from '../shared/world-layout';

// The break in the collision kerb is a level entrance. Continue the
// paving at grade instead of drawing a raised slab across a free path.
export function driveways(graph: RoadGraph, layout: WorldLayout, through: ReadonlySet<number>) {
  const roads = streets(graph);
  const pads: Placement[] = [];
  const regions = [...(layout.waterZones ?? []), ...(layout.parkZones ?? [])];
  for (const index of through) {
    const pair = roads.filter((e) => e.fromNodeIndex === index || e.toNodeIndex === index);
    const [a, b] = pair;
    if (!a || !b || a.district === 'highway' || b.district === 'highway') continue;
    const sign = a.toNodeIndex === index ? 1 : -1;
    const n = graph.nodes[index]!;
    const length = a.setbackM + b.setbackM;
    const sections = Math.ceil(length / 4.9);
    const step = length / sections;
    for (const side of [-1, 1]) {
      const offset = a.roadHalfWidthM + sidewalk.offset;
      const x = n.x + side * offset * a.rightX;
      const z = n.z + side * offset * a.rightZ;
      // Leave the existing water cut, lawns and any other crossing open.
      const r = Math.hypot(Math.max(a.setbackM, b.setbackM), sidewalk.width / 2 + 0.35);
      if (
        regions.some((p) => {
          const c = Math.cos(p.yawRad),
            s = Math.sin(p.yawRad),
            u = x - p.x,
            v = z - p.z;
          return (
            Math.abs(c * u - s * v) < p.halfWidthX + r &&
            Math.abs(s * u + c * v) < p.halfLengthZ + r
          );
        })
      )
        continue;
      if (
        roads.some((e) => {
          if (e === a || e === b) return false;
          const dx = x - e.startX,
            dz = z - e.startZ;
          const l = dx * e.dirX + dz * e.dirZ;
          return (
            Math.abs(dx * e.rightX + dz * e.rightZ) < e.roadHalfWidthM + r &&
            l >= -e.setbackM - r &&
            l <= e.lengthM + e.setbackM + r
          );
        })
      )
        continue;
      const slab = (d: number, w: number, width: number, color: number) => {
        pads.push({
          center: [
            x + a.dirX * d + side * a.rightX * w,
            0.0009,
            z + a.dirZ * d + side * a.rightZ * w,
          ],
          size: [width, 0.0018, step - 0.022],
          yaw: a.yawRad,
          color,
        });
      };
      for (let i = 0; i < sections; i++) {
        const d = sign * (-a.setbackM + step * (i + 0.5));
        slab(d, 0, sidewalk.width, (i + index) % 3 === 0 ? 0x918c84 : 0x89867f);
        slab(d, 0.17 - sidewalk.offset, 0.326, i === 0 || i === sections - 1 ? 0xb4ad9f : 0x938d81);
      }
    }
  }
  return pads;
}
