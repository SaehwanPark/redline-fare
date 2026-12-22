import { throughNodes, lanePaint } from './street-paint';
import { waterfront } from './waterfront';
import { findNearestEdge, type DistrictTag, type RoadEdge, type RoadGraph } from './road-graph';
import type { WorldLayout, WallDef } from './world-layout';
import { inRoad, streets, streetBorder, sidewalk, type Placement } from './street-border';

export type StreetLamp = Placement & { readonly district: DistrictTag };

export const fixture = {
  treeRadius: 0.246,
  treeHeight: 5.538,
  signalWidth: 0.347,
  signalHeight: 0.57,
  signalShaft: 0.184,
  lampShaft: 0.141,
  poleWidth: 0.325,
  poleHeight: 0.93,
  benchLength: 2.1,
  benchDepth: 0.72,
  benchHeight: 1.13,
};

const signalOffset = 1.2;
const bridgePad = { width: 1.6, height: 0.16, length: 1 };

export type SignalMast = WallDef & { readonly edgeIndex: number };

/** Stop-line masts. Keep the overhead arm clear of road traffic. */
export function signalMasts(
  graph: RoadGraph,
  clear?: (x: number, z: number, edge: RoadEdge, back: number) => boolean,
) {
  const free = clear ?? ((x: number, z: number) => !inRoad(graph.edges, x, z, 0.65));
  const masts: SignalMast[] = [];
  for (const node of graph.nodes) {
    if (!node.hasSignal) continue;
    for (const index of node.incomingEdgeIndices) {
      const edge = graph.edges[index]!;
      const offset = edge.roadHalfWidthM + signalOffset;
      // At skew junctions the nominal stop line may be inside a crossing
      // street. Walk upstream along the same pavement until the foot clears it.
      for (let back = 0; back <= edge.lengthM / 2; back += 0.5) {
        const centerX = edge.endX + edge.rightX * offset - edge.dirX * back;
        const centerZ = edge.endZ + edge.rightZ * offset - edge.dirZ * back;
        if (!free(centerX, centerZ, edge, back)) continue;
        masts.push({
          edgeIndex: index,
          id: 'signal_' + edge.id,
          fixture: 'signal',
          centerX,
          centerZ,
          yawRad: edge.yawRad,
          halfWidthX: fixture.signalWidth / 2,
          halfLengthZ: fixture.signalWidth / 2,
          heightM: fixture.signalHeight,
        });
        break;
      }
    }
  }
  return masts;
}

const foliage = [
  0x547946, 0x6c8b3c, 0x406844, 0x317156, 0xaeb24a, 0x72984b, 0x487251, 0x96ad44, 0xa86731,
];
const banners = [0xa43732, 0x1d6779, 0xd29229, 0x345491];

/** Derive detail from the same road and park footprints used to build the
 * city. Visuals and static contacts share this one placement pass. */
export function streetLayout(
  graph: RoadGraph,
  layout: Pick<WorldLayout, 'waterZones' | 'parkZones' | 'landmarks'>,
) {
  const trees: (Placement & { readonly district: DistrictTag; readonly seed: number })[] = [],
    benches: Placement[] = [],
    flags: Placement[] = [],
    lamps: StreetLamp[] = [];
  const edges = streets(graph);
  const occupied: [number, number][] = [];
  function overWater(x: number, z: number, margin: number) {
    for (const water of layout.waterZones ?? []) {
      const x0 = x - water.x,
        z0 = z - water.z;
      const c = Math.cos(water.yawRad),
        s = Math.sin(water.yawRad);
      if (
        Math.abs(x0 * c - z0 * s) < water.halfWidthX + margin &&
        Math.abs(x0 * s + z0 * c) < water.halfLengthZ + margin
      )
        return true;
    }
    return false;
  }
  function clear(x: number, z: number, margin: number, spacing = 4, onDeck = false) {
    if (inRoad(edges, x, z, margin) || (!onDeck && overWater(x, z, margin))) return false;
    for (const curb of graph.curbAnchors) {
      const dx = x - curb.pos.x,
        dz = z - curb.pos.z;
      if (
        Math.abs(dx * curb.dirX + dz * curb.dirZ) < curb.lengthM / 2 + 5 &&
        Math.abs(dx * curb.rightX + dz * curb.rightZ) < curb.widthM / 2 + margin + 2
      )
        return false;
    }
    for (const b of graph.buildings) {
      if (
        Math.abs(x - b.centerX) < b.halfWidthX + margin + 1.5 &&
        Math.abs(z - b.centerZ) < b.halfLengthZ + margin + 1.5
      )
        return false;
    }
    for (const l of layout.landmarks ?? []) {
      if (
        Math.abs(x - l.x) < l.halfWidthX + margin + 2 &&
        Math.abs(z - l.z) < l.halfLengthZ + margin + 2
      )
        return false;
    }
    for (let i = 0; i < occupied.length; i++) {
      const point = occupied[i]!;
      if ((point[0] - x) ** 2 + (point[1] - z) ** 2 < spacing ** 2) return false;
    }
    occupied.push([x, z]);
    return true;
  }
  function placeTree(x: number, z: number, seed: number, large: boolean, district: DistrictTag) {
    const size = (large ? 1.17 : 0.83) + (0.26 * ((seed * 37) % 11)) / 11;
    trees.push({
      seed,
      district,
      center: [x, 0, z],
      size: [size, size, size],
      yaw: seed * 1.137,
      color: foliage[seed % foliage.length]!,
    });
  }

  for (const [i, e] of edges.entries()) {
    const highway = e.district === 'highway';
    const park = e.district === 'parkway';
    const spacing = highway ? 49 : park ? 31 : 26;
    const sections = Math.max(1, Math.floor((e.lengthM - 2) / spacing));
    const step = e.lengthM / sections;
    if (step < 16) continue;
    for (const side of [-1, 1]) {
      const yaw = e.yawRad + (side > 0 ? 0 : Math.PI);
      for (let j = 0; j < sections; j++) {
        const seed = i * 71 + j * 13 + (side + 1) * 4;
        const d = (j + 0.54) * step;
        const lateral = side * (e.roadHalfWidthM + sidewalk.poleOffset);
        const lx = e.startX + e.dirX * d + e.rightX * lateral;
        const lz = e.startZ + e.dirZ * d + e.rightZ * lateral;
        if (clear(lx, lz, 0.65)) {
          const poleId = 'lamp_' + lamps.length;
          lamps.push({
            poleId,
            district: e.district,
            center: [lx, 0, lz],
            size: [1, 1, 1],
            yaw,
            color: 0xffffff,
          });
          if (park || (!highway && e.isMajor && seed % 2 === 0)) {
            flags.push({
              poleId,
              center: [lx, 0, lz],
              size: [1, 1, 1],
              yaw,
              color: banners[seed % banners.length]!,
            });
          }
        }
        if (highway) continue;
        const treesPerSpan = park ? 2 : 1;
        for (let k = 0; k < treesPerSpan; k++) {
          const along = (j + (k + 0.34) / treesPerSpan) * step;
          const across = side * (e.roadHalfWidthM + (park ? 3.94 : 2.45));
          const x = e.startX + e.dirX * along + e.rightX * across;
          const z = e.startZ + e.dirZ * along + e.rightZ * across;
          if (clear(x, z, 2.18)) placeTree(x, z, seed + k, park, e.district);
        }
        if (seed % 3 === 0 || park) {
          const along = (j + 0.791) * step;
          const x = e.startX + e.dirX * along + e.rightX * side * (e.roadHalfWidthM + 2.634);
          const z = e.startZ + e.dirZ * along + e.rightZ * side * (e.roadHalfWidthM + 2.634);
          if (clear(x, z, 1.687))
            benches.push({ center: [x, 0.127, z], size: [1, 1, 1], yaw, color: 0xffffff });
        }
      }
    }
  }
  for (const [n, park] of (layout.parkZones ?? []).entries()) {
    const near = findNearestEdge(graph, park.x, park.z);
    const district = graph.edges[near.edgeIndex]?.district ?? 'parkway';
    for (let i = 0; i < 86; i++) {
      const x = park.x + park.halfWidthX * Math.sin(7.218 * i);
      const z = park.z + park.halfLengthZ * Math.cos(i * 1.817);
      if (clear(x, z, 3.35)) placeTree(x, z, i + 115 * n, true, district);
    }
  }
  const obstacles: WallDef[] = [];
  function add(
    entries: Placement[],
    kind: 'tree' | 'lamp' | 'bench',
    width: number,
    height: number,
    length: number,
  ) {
    for (const [i, entry] of entries.entries()) {
      obstacles.push({
        id: entry.poleId ?? kind + '_' + i,
        fixture: kind,
        centerX: entry.center[0],
        centerZ: entry.center[2],
        halfWidthX: (width * entry.size[0]) / 2,
        heightM: height * entry.size[1],
        halfLengthZ: (length * entry.size[2]) / 2,
        yawRad: entry.yaw,
      });
    }
  }
  add(trees, 'tree', 2 * fixture.treeRadius, fixture.treeHeight, 2 * fixture.treeRadius);
  add(lamps, 'lamp', fixture.poleWidth, fixture.poleHeight, fixture.poleWidth);
  add(benches, 'bench', fixture.benchDepth, fixture.benchHeight, fixture.benchLength);
  const pads: Placement[] = [];
  const signals = signalMasts(graph, (x, z, edge, back) => {
    // The river continues under the bridge. Mount the post beside the rail
    // instead of walking all the way to the bank to find dry ground.
    const bridge = edge.district === 'highway' && overWater(x, z, 0.65);
    if (bridge && back < bridgePad.length / 2) return false;
    if (!clear(x, z, 0.65, 1.75, bridge)) return false;
    if (bridge) {
      const { width, height, length } = bridgePad;
      const inset = signalOffset - width / 2;
      pads.push({
        center: [x - edge.rightX * inset, height / 2, z - edge.rightZ * inset],
        size: [width, height, length],
        color: 0xb2ac9f,
        yaw: edge.yawRad,
      });
    }
    return true;
  });
  obstacles.push(...signals);
  const through = throughNodes(graph, edges);
  const lanes = lanePaint(edges, through);
  const borders = streetBorder(graph, obstacles, through);
  borders.props.push(...pads);
  const rivers = (layout.waterZones ?? []).map((zone) => waterfront(zone, edges));
  return { signals, trees, benches, flags, lamps, obstacles, borders, rivers, lanes };
}
