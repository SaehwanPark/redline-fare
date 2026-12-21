import type { RoadEdge, RoadGraph } from './road-graph';
import type { CurbDef } from './world-layout';
export interface Placement {
  readonly poleId?: string;
  readonly center: readonly [number, number, number];
  readonly size: readonly [number, number, number];
  readonly yaw: number;
  readonly color: number;
}
export const sidewalk = { offset: 1.965, width: 3.26, height: 0.132, poleOffset: 1.16 };
const kerb = { width: 0.34, height: 0.164, inset: 0.004, gap: 0.022 };
export function streets(graph: RoadGraph) {
  return graph.edges.filter((e) => e.oppositeEdgeIndex < 0 || e.index < e.oppositeEdgeIndex);
}

/** Construction-time check for street furniture near diagonal ramps and junctions. */
export function inRoad(edges: readonly RoadEdge[], x: number, z: number, clearance: number) {
  for (const edge of edges) {
    const dx = x - edge.startX,
      dz = z - edge.startZ;
    if (Math.abs(dx * edge.rightX + dz * edge.rightZ) > edge.roadHalfWidthM + clearance) continue;
    const along = dx * edge.dirX + dz * edge.dirZ;
    if (along >= -edge.setbackM - clearance && along <= edge.lengthM + edge.setbackM + clearance)
      return true;
  }
  return false;
}

function border(
  edge: RoadEdge,
  edges: readonly RoadEdge[],
  props: Placement[],
  paint: Placement[],
  curbs: CurbDef[],
) {
  const length = edge.lengthM;
  const half = edge.roadHalfWidthM;
  const highway = edge.district === 'highway';
  function add(
    target: Placement[],
    along: number,
    lateral: number,
    width: number,
    height: number,
    depth: number,
    y: number,
    color: number,
  ) {
    target.push({
      center: [
        edge.startX + edge.dirX * along + edge.rightX * lateral,
        y,
        edge.startZ + edge.dirZ * along + edge.rightZ * lateral,
      ],
      size: [width, height, depth],
      yaw: edge.yawRad,
      color,
    });
  }

  if (length < 9) return;
  for (const side of [-1, 1]) {
    add(paint, length * 0.5, side * (half - 0.32), 0.105, 1, length - 0.2, 0.018, 0xb9c1bc);
    // A broken-up kerb leaves turn openings where another deck crosses
    // the segment away from a node, particularly on flyover approaches.
    const count = Math.ceil(length / 5);
    const step = length / count;
    const reach = half + 0.55;
    // Join contiguous slabs into one wheel support, preserving junction gaps.
    let start = -1;
    function finish(end: number) {
      if (start < 0) return;
      const along = ((start + end) * step) / 2;
      curbs.push({
        id: 'kerb_' + edge.index + '_' + side + '_' + start,
        centerX:
          edge.startX +
          edge.dirX * along +
          edge.rightX * side * (half + kerb.width / 2 + kerb.inset),
        centerZ:
          edge.startZ +
          edge.dirZ * along +
          edge.rightZ * side * (half + kerb.width / 2 + kerb.inset),
        halfWidthX: kerb.width / 2,
        halfLengthZ: ((end - start) * step - kerb.gap) / 2,
        heightM: kerb.height,
        yawRad: edge.yawRad,
      });
      start = -1;
    }
    for (let i = 0; i < count; i++) {
      const d = (i + 0.5) * step;
      const x = edge.startX + edge.dirX * d + edge.rightX * reach * side;
      const z = edge.startZ + edge.dirZ * d + edge.rightZ * reach * side;
      if (inRoad(edges, x, z, 0.35)) {
        finish(i);
        continue;
      }
      if (start < 0) start = i;
      add(
        props,
        d,
        side * (half + kerb.width / 2 + kerb.inset),
        kerb.width,
        kerb.height,
        step - kerb.gap,
        kerb.height / 2,
        highway ? 0x787c86 : 0xc2bdaf,
      );
      if (highway) {
        add(props, d, side * reach, 0.38, 0.56, step - 0.035, 0.28, 0xb2ac9f);
        add(props, d, side * reach, 0.45, 0.088, step - 0.035, 0.603, 0xe7dfcf);
        if (i % 2 === 0) add(props, d, side * (reach - 0.203), 0.032, 0.105, 0.281, 0.43, 0xffc34f);
      } else {
        add(
          props,
          d,
          side * (half + sidewalk.offset),
          sidewalk.width,
          sidewalk.height,
          step - 0.018,
          sidewalk.height / 2,
          i % 3 === 0 ? 0x938d85 : 0x9a948c,
        );
      }
    }
    finish(count);
  }
  if (highway || length < 21) return;
  for (const side of [-1, 1]) {
    const count = Math.floor((2 * half - 1.2) / 0.87);
    for (let k = 0; k < count; k++) {
      const lateral = (k - (count - 1) * 0.5) * 0.87;
      add(paint, side < 0 ? -1.155 : length + 1.155, lateral, 0.495, 1, 2.14, 0.019, 0xd7d7cb);
    }
    if (side === 1 || !edge.oneWay) {
      add(
        paint,
        side < 0 ? 0.84 : length - 0.84,
        edge.oneWay ? 0 : side * half * 0.5,
        (edge.oneWay ? 2 : 1) * half - 0.66,
        1,
        0.31,
        0.02,
        0xe4e6db,
      );
    }
  }
}

export function streetBorder(graph: RoadGraph) {
  const edges = streets(graph);
  const props: Placement[] = [],
    paint: Placement[] = [],
    curbs: CurbDef[] = [];
  for (const edge of edges) border(edge, edges, props, paint, curbs);
  return { props, paint, curbs };
}
