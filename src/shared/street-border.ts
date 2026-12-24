import { roadSpan, sectors } from './street-paint';
import type { RoadEdge, RoadGraph } from './road-graph';
import type { CurbDef, WallDef } from './world-layout';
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

/** Shared road footprint for driving and street furniture, including junction setbacks. */
export function inRoad(edges: readonly RoadEdge[], x: number, z: number, clearance: number) {
  for (let i = 0; i < edges.length; i++) {
    const edge = edges[i]!;
    const dx = x - edge.startX,
      dz = z - edge.startZ;
    if (Math.abs(dx * edge.rightX + dz * edge.rightZ) > edge.roadHalfWidthM + clearance) continue;
    const along = dx * edge.dirX + dz * edge.dirZ;
    if (along >= -edge.setbackM - clearance && along <= edge.lengthM + edge.setbackM + clearance)
      return true;
  }
  return false;
}

// Trim one continuous rail at junctions and breakaway mast openings.
function railSpans(
  edge: RoadEdge,
  poles: readonly WallDef[],
  lateralOffset: number,
  first: number,
  last: number,
) {
  const spans: { from: number; to: number; length: number }[] = [];
  const cuts: { from: number; to: number }[] = [];

  for (const pole of poles) {
    if (pole.fixture !== 'lamp' && pole.fixture !== 'signal') continue;
    const dx = pole.centerX - edge.startX,
      dz = pole.centerZ - edge.startZ;
    // A diagonal junction may place a mast facing along this rail.
    // Clear the swept bumper on both sides of the breakaway support.
    const ux = Math.cos(pole.yawRad),
      uz = -Math.sin(pole.yawRad);
    const lateral = dx * edge.rightX + dz * edge.rightZ - lateralOffset;
    if (Math.abs(lateral) > 5.6) continue;
    const across = ux * edge.rightX + uz * edge.rightZ;
    const along = ux * edge.dirX + uz * edge.dirZ;
    const t = dx * edge.dirX + dz * edge.dirZ;
    for (let d = -3.5; d <= 4; d += 0.5) {
      if (Math.abs(lateral + d * across) > 1.6) continue;
      const center = t + d * along;
      if (center > first - 1.5 && center < last + 1.5)
        cuts.push({ from: center - 1.5, to: center + 1.5 });
    }
  }
  cuts.sort((a, b) => a.from - b.from);
  let from = first;
  for (const cut of [...cuts, { from: last, to: last }]) {
    const to = cut.from;
    const length = to - from;
    if (length > 1) spans.push({ from, to, length });
    from = Math.max(from, cut.to);
  }
  return spans;
}

function border(
  edge: RoadEdge,
  edges: readonly RoadEdge[],
  props: Placement[],
  paint: Placement[],
  curbs: CurbDef[],
  rails: WallDef[],
  poles: readonly WallDef[],
  through: ReadonlySet<number>,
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
  const junction = sectors(edge, edges);
  for (const side of [-1, 1]) {
    const span = roadSpan(edge, through, 0.1, junction, side * (half - 0.32), 0.105);
    if (span.to > span.from)
      add(
        paint,
        (span.from + span.to) * 0.5,
        side * (half - 0.32),
        0.105,
        1,
        span.to - span.from,
        0.018,
        0xb9c1bc,
      );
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
      if (highway) {
        for (const { from, to, length } of railSpans(
          edge,
          poles,
          side * reach,
          start * step + 0.0175,
          end * step - 0.0175,
        )) {
          const mid = (from + to) / 2;
          rails.push({
            id: 'rail_' + edge.index + '_' + side + '_' + rails.length,
            fixture: 'rail',
            centerX: edge.startX + edge.dirX * mid + edge.rightX * side * reach,
            centerZ: edge.startZ + edge.dirZ * mid + edge.rightZ * side * reach,
            halfWidthX: 0.225,
            halfLengthZ: length / 2,
            heightM: 1.08,
            yawRad: edge.yawRad,
          });
          add(props, mid, side * reach, 0.45, 1, length, 0.5, 0xb2ac9f);
          add(props, mid, side * reach, 0.45, 0.08, length, 1.04, 0xe7dfcf);
          for (let d = from + 0.5; d < to - 0.15; d += 7.5) {
            add(props, d, side * (reach - 0.211), 0.032, 0.105, 0.281, 0.82, 0xffc34f);
          }
        }
      }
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
      if (!highway) {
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
    if (through.has(side < 0 ? edge.fromNodeIndex : edge.toNodeIndex)) continue;
    const limits = side < 0 ? junction.start : junction.end;
    const left = Math.min(half - 0.6, limits.space(-1, -2.225));
    const right = Math.min(half - 0.6, limits.space(1, -2.225));
    const count = Math.floor((left + right) / 0.87);
    for (let k = 0; k < count; k++) {
      const lateral = (right - left) / 2 + (k - (count - 1) * 0.5) * 0.87;
      add(paint, side < 0 ? -1.155 : length + 1.155, lateral, 0.495, 1, 2.14, 0.019, 0xd7d7cb);
    }
    if (side === 1 || !edge.oneWay) {
      const lo =
        side === 1 && !edge.oneWay ? 0.36 : -Math.min(half - 0.45, limits.space(-1, 0.685));
      const hi =
        side === -1 && !edge.oneWay ? -0.36 : Math.min(half - 0.45, limits.space(1, 0.685));
      if (hi <= lo) continue;
      add(
        paint,
        side < 0 ? 0.84 : length - 0.84,
        (lo + hi) * 0.5,
        hi - lo,
        1,
        0.31,
        0.02,
        0xe4e6db,
      );
    }
  }
}

export function streetBorder(
  graph: RoadGraph,
  poles: readonly WallDef[] = [],
  through: ReadonlySet<number> = new Set(),
) {
  const edges = streets(graph);
  const props: Placement[] = [],
    paint: Placement[] = [],
    curbs: CurbDef[] = [],
    rails: WallDef[] = [];
  for (const edge of edges) border(edge, edges, props, paint, curbs, rails, poles, through);
  return { props, paint, curbs, rails };
}
