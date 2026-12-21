import { signalMasts } from '../shared/street-layout';
import {
  buildRoadGraph,
  type BuildingBlockDef,
  type CurbAnchorDef,
  type DistrictTag,
  type RoadEdgeDef,
  type RoadGraph,
  type RoadGraphDef,
  type RoadNodeDef,
} from '../shared/road-graph';
import type { SurfaceTag } from '../shared/types';
import type {
  ConeDef,
  LaneMarkerDef,
  SurfacePadDef,
  WallDef,
  WorldLayout,
} from '../shared/world-layout';

const BLOCK_PITCH_M = 90;
const COORDS = [-180, -90, 0, 90, 180] as const;
const HALF_EXTENT_M = 208;
const INTERSECTION_SETBACK_M = 9.5;

interface StreetSpec {
  readonly name: string;
  readonly district: DistrictTag;
  readonly surface: SurfaceTag;
  readonly speedLimitMs: number;
  readonly laneCount: number;
  readonly laneWidthM: number;
  readonly oneWayDir: 0 | 1 | -1; // 0 = two-way, 1 = increasing coord, -1 = decreasing coord
  readonly isMajor: boolean;
  readonly roadHalfWidthM: number;
}

// North-South streets (constant X, travel along Z; -Z is North)
const NS_STREETS: readonly StreetSpec[] = [
  {
    name: '22nd St',
    district: 'parkway',
    surface: 'asphalt',
    speedLimitMs: 14,
    laneCount: 1,
    laneWidthM: 3.8,
    oneWayDir: 0,
    isMajor: false,
    roadHalfWidthM: 4.5,
  },
  {
    name: '15th St (Trolley)',
    district: 'old_city',
    surface: 'trolley_rail',
    speedLimitMs: 12,
    laneCount: 1,
    laneWidthM: 3.8,
    oneWayDir: 0,
    isMajor: false,
    roadHalfWidthM: 4.5,
  },
  {
    name: 'Broad Blvd',
    district: 'center_city',
    surface: 'asphalt',
    speedLimitMs: 19,
    laneCount: 2,
    laneWidthM: 3.5,
    oneWayDir: 0,
    isMajor: true,
    roadHalfWidthM: 7.4,
  },
  {
    name: '11th St',
    district: 'center_city',
    surface: 'asphalt',
    speedLimitMs: 13.5,
    laneCount: 2,
    laneWidthM: 3.6,
    oneWayDir: -1, // 1-way Northbound (-Z)
    isMajor: false,
    roadHalfWidthM: 4.2,
  },
  {
    name: '3rd St (Cobble)',
    district: 'old_city',
    surface: 'cobblestone',
    speedLimitMs: 11.5,
    laneCount: 1,
    laneWidthM: 3.8,
    oneWayDir: 0,
    isMajor: false,
    roadHalfWidthM: 4.5,
  },
];

// East-West streets (constant Z, travel along X; +X is East)
const EW_STREETS: readonly StreetSpec[] = [
  {
    name: 'Spring Garden',
    district: 'parkway',
    surface: 'asphalt',
    speedLimitMs: 14.5,
    laneCount: 1,
    laneWidthM: 3.8,
    oneWayDir: 0,
    isMajor: false,
    roadHalfWidthM: 4.5,
  },
  {
    name: 'Vine St',
    district: 'parkway',
    surface: 'asphalt',
    speedLimitMs: 15.5,
    laneCount: 2,
    laneWidthM: 3.6,
    oneWayDir: 1, // 1-way Eastbound (+X)
    isMajor: false,
    roadHalfWidthM: 4.2,
  },
  {
    name: 'Market Pkwy',
    district: 'center_city',
    surface: 'asphalt',
    speedLimitMs: 18,
    laneCount: 2,
    laneWidthM: 3.5,
    oneWayDir: 0,
    isMajor: true,
    roadHalfWidthM: 7.4,
  },
  {
    name: 'Chestnut St (Cobble)',
    district: 'old_city',
    surface: 'cobblestone',
    speedLimitMs: 11.5,
    laneCount: 2,
    laneWidthM: 3.6,
    oneWayDir: -1, // 1-way Westbound (-X)
    isMajor: false,
    roadHalfWidthM: 4.2,
  },
  {
    name: 'South St',
    district: 'old_city',
    surface: 'asphalt',
    speedLimitMs: 13.5,
    laneCount: 1,
    laneWidthM: 3.8,
    oneWayDir: 0,
    isMajor: false,
    roadHalfWidthM: 4.5,
  },
];

function nodeId(col: number, row: number): string {
  return `n_${col}_${row}`;
}

function buildMiniCityDef(): RoadGraphDef {
  const nodes: RoadNodeDef[] = [];
  for (let row = 0; row < 5; row += 1) {
    for (let col = 0; col < 5; col += 1) {
      const x = COORDS[col] ?? 0;
      const z = COORDS[row] ?? 0;
      const ns = NS_STREETS[col]!;
      const ew = EW_STREETS[row]!;
      const isCorner = (col === 0 || col === 4) && (row === 0 || row === 4);
      const hasSignal =
        !isCorner &&
        (ns.isMajor || ew.isMajor || (col === 1 && row === 1) || (col === 3 && row === 3));
      nodes.push({
        id: nodeId(col, row),
        x,
        z,
        hasSignal,
        signalCycleSec: 22,
        signalOffsetSec: ((col + row) * 4.5) % 22,
        label: `${ns.name} & ${ew.name}`,
      });
    }
  }

  const edges: RoadEdgeDef[] = [];

  // Vertical (N-S) edges
  for (let col = 0; col < 5; col += 1) {
    const spec = NS_STREETS[col]!;
    for (let row = 0; row < 4; row += 1) {
      const nA = nodeId(col, row);
      const nB = nodeId(col, row + 1);
      if (spec.oneWayDir === 0 || spec.oneWayDir === 1) {
        edges.push({
          id: `e_ns_${col}_${row}_s`,
          fromNodeId: nA,
          toNodeId: nB,
          streetName: spec.name,
          district: spec.district,
          surface: spec.surface,
          speedLimitMs: spec.speedLimitMs,
          laneCount: spec.laneCount,
          laneWidthM: spec.laneWidthM,
          oneWay: spec.oneWayDir !== 0,
          isMajor: spec.isMajor,
          roadHalfWidthM: spec.roadHalfWidthM,
        });
      }
      if (spec.oneWayDir === 0 || spec.oneWayDir === -1) {
        edges.push({
          id: `e_ns_${col}_${row}_n`,
          fromNodeId: nB,
          toNodeId: nA,
          streetName: spec.name,
          district: spec.district,
          surface: spec.surface,
          speedLimitMs: spec.speedLimitMs,
          laneCount: spec.laneCount,
          laneWidthM: spec.laneWidthM,
          oneWay: spec.oneWayDir !== 0,
          isMajor: spec.isMajor,
          roadHalfWidthM: spec.roadHalfWidthM,
        });
      }
    }
  }

  // Horizontal (E-W) edges
  for (let row = 0; row < 5; row += 1) {
    const spec = EW_STREETS[row]!;
    for (let col = 0; col < 4; col += 1) {
      const nA = nodeId(col, row);
      const nB = nodeId(col + 1, row);
      if (spec.oneWayDir === 0 || spec.oneWayDir === 1) {
        edges.push({
          id: `e_ew_${col}_${row}_e`,
          fromNodeId: nA,
          toNodeId: nB,
          streetName: spec.name,
          district: spec.district,
          surface: spec.surface,
          speedLimitMs: spec.speedLimitMs,
          laneCount: spec.laneCount,
          laneWidthM: spec.laneWidthM,
          oneWay: spec.oneWayDir !== 0,
          isMajor: spec.isMajor,
          roadHalfWidthM: spec.roadHalfWidthM,
        });
      }
      if (spec.oneWayDir === 0 || spec.oneWayDir === -1) {
        edges.push({
          id: `e_ew_${col}_${row}_w`,
          fromNodeId: nB,
          toNodeId: nA,
          streetName: spec.name,
          district: spec.district,
          surface: spec.surface,
          speedLimitMs: spec.speedLimitMs,
          laneCount: spec.laneCount,
          laneWidthM: spec.laneWidthM,
          oneWay: spec.oneWayDir !== 0,
          isMajor: spec.isMajor,
          roadHalfWidthM: spec.roadHalfWidthM,
        });
      }
    }
  }

  // 12 curb anchors spread evenly across all 4x4 districts and road surfaces
  const curbAnchors: CurbAnchorDef[] = [
    {
      id: 'anc_city_hall_n',
      name: 'City Hall North',
      edgeId: 'e_ns_2_1_n',
      tAlongEdge: 0.5,
      lengthM: 9.2,
      widthM: 4.8,
      district: 'center_city',
    },
    {
      id: 'anc_broad_south',
      name: 'Broad & South Plaza',
      edgeId: 'e_ns_2_3_n',
      tAlongEdge: 0.5,
      lengthM: 9.2,
      widthM: 4.8,
      district: 'center_city',
    },
    {
      id: 'anc_broad_mid_s',
      name: 'Kimmel Center Curb',
      edgeId: 'e_ns_2_2_s',
      tAlongEdge: 0.5,
      lengthM: 9.2,
      widthM: 4.8,
      district: 'center_city',
    },
    {
      id: 'anc_market_w',
      name: '30th St Connector',
      edgeId: 'e_ew_0_2_e',
      tAlongEdge: 0.5,
      lengthM: 9.2,
      widthM: 4.8,
      district: 'parkway',
    },
    {
      id: 'anc_market_e',
      name: 'Reading Terminal East',
      edgeId: 'e_ew_3_2_w',
      tAlongEdge: 0.5,
      lengthM: 9.2,
      widthM: 4.8,
      district: 'center_city',
    },
    {
      id: 'anc_logan_parkway',
      name: 'Logan Circle Curb',
      edgeId: 'e_ew_1_0_e',
      tAlongEdge: 0.5,
      lengthM: 9.0,
      widthM: 4.6,
      district: 'parkway',
    },
    {
      id: 'anc_vine_exp',
      name: 'Vine St Ramp Curb',
      edgeId: 'e_ew_1_1_e',
      tAlongEdge: 0.52,
      lengthM: 9.0,
      widthM: 4.6,
      district: 'parkway',
    },
    {
      id: 'anc_15th_trolley',
      name: '15th St Trolley Stop',
      edgeId: 'e_ns_1_1_s',
      tAlongEdge: 0.5,
      lengthM: 9.0,
      widthM: 4.6,
      district: 'old_city',
    },
    {
      id: 'anc_11th_chinatown',
      name: 'Chinatown Arch Curb',
      edgeId: 'e_ns_3_1_n',
      tAlongEdge: 0.5,
      lengthM: 9.0,
      widthM: 4.6,
      district: 'center_city',
    },
    {
      id: 'anc_chestnut_cobble',
      name: 'Elfreth Cobble Stop',
      edgeId: 'e_ew_3_3_w',
      tAlongEdge: 0.5,
      lengthM: 9.0,
      widthM: 4.6,
      district: 'old_city',
    },
    {
      id: 'anc_3rd_oldcity',
      name: 'Old City Brick Curb',
      edgeId: 'e_ns_4_2_s',
      tAlongEdge: 0.5,
      lengthM: 9.0,
      widthM: 4.6,
      district: 'old_city',
    },
    {
      id: 'anc_south_st',
      name: 'South St Corner',
      edgeId: 'e_ew_2_4_e',
      tAlongEdge: 0.5,
      lengthM: 9.0,
      widthM: 4.6,
      district: 'old_city',
    },
  ];

  // 16 stylized Philly city block footprints (guaranteed clear of all roads + generous sidewalks)
  const blockPalettes = [
    { color: 0x9b4d3f, trim: 0x5f342d }, // brick rowhouse terracotta
    { color: 0x64748b, trim: 0x334155 }, // center city slate tower
    { color: 0x8d5b4c, trim: 0x4f352f }, // warm brownstone
    { color: 0x475569, trim: 0x1e293b }, // modern dark glass
  ] as const;

  const buildings: BuildingBlockDef[] = [];
  for (let br = 0; br < 4; br += 1) {
    for (let bc = 0; bc < 4; bc += 1) {
      const xMin = COORDS[bc]!;
      const xMax = COORDS[bc + 1]!;
      const zMin = COORDS[br]!;
      const zMax = COORDS[br + 1]!;
      const leftRoad = NS_STREETS[bc]!.roadHalfWidthM;
      const rightRoad = NS_STREETS[bc + 1]!.roadHalfWidthM;
      const topRoad = EW_STREETS[br]!.roadHalfWidthM;
      const botRoad = EW_STREETS[br + 1]!.roadHalfWidthM;
      const sidewalkPad = 4.2;

      const innerMinX = xMin + leftRoad + sidewalkPad;
      const innerMaxX = xMax - rightRoad - sidewalkPad;
      const innerMinZ = zMin + topRoad + sidewalkPad;
      const innerMaxZ = zMax - botRoad - sidewalkPad;

      const cx = (innerMinX + innerMaxX) * 0.5;
      const cz = (innerMinZ + innerMaxZ) * 0.5;
      const hw = Math.max(12, (innerMaxX - innerMinX) * 0.5);
      const hl = Math.max(12, (innerMaxZ - innerMinZ) * 0.5);

      const isCenter = (bc === 1 || bc === 2) && (br === 1 || br === 2);
      const isOldCity = bc === 3 || br === 3;
      const paletteIdx = isCenter ? 1 : isOldCity ? ((bc + br) % 2 === 0 ? 0 : 2) : 3;
      const palette = blockPalettes[paletteIdx] ?? blockPalettes[0];
      const heightM = isCenter
        ? 30 + ((bc * 7 + br * 11) % 26)
        : isOldCity
          ? 12 + ((bc * 3 + br * 5) % 8)
          : 18 + ((bc * 5 + br * 9) % 14);

      buildings.push({
        id: `block_${bc}_${br}`,
        centerX: cx,
        centerZ: cz,
        halfWidthX: hw,
        heightM,
        halfLengthZ: hl,
        colorHex: palette.color,
        trimColorHex: palette.trim,
      });
    }
  }

  return {
    name: 'Redline Fare 4×4 Mini City',
    halfExtentM: HALF_EXTENT_M,
    intersectionSetbackM: INTERSECTION_SETBACK_M,
    nodes,
    edges,
    curbAnchors,
    buildings,
    spawnNodeId: 'n_2_3',
    spawnEdgeId: 'e_ns_2_2_n',
  };
}

function buildWorldLayoutFromGraph(graph: RoadGraph): WorldLayout {
  const surfacePads: SurfacePadDef[] = [];
  const laneMarkers: LaneMarkerDef[] = [];
  const seenCorridors = new Set<string>();

  for (const edge of graph.edges) {
    const a = edge.fromNodeIndex;
    const b = edge.toNodeIndex;
    const pairKey = a < b ? `${a}_${b}` : `${b}_${a}`;
    if (seenCorridors.has(pairKey)) continue;
    seenCorridors.add(pairKey);

    const nA = graph.nodes[a]!;
    const nB = graph.nodes[b]!;
    const isNS = Math.abs(nB.z - nA.z) > Math.abs(nB.x - nA.x);
    const cx = (nA.x + nB.x) * 0.5;
    const cz = (nA.z + nB.z) * 0.5;
    const halfLen = BLOCK_PITCH_M * 0.5;

    if (edge.surface !== 'asphalt') {
      surfacePads.push({
        id: `pad_${edge.id}`,
        surface: edge.surface,
        centerX: cx,
        centerZ: cz,
        halfWidthX: isNS ? edge.roadHalfWidthM : halfLen,
        halfLengthZ: isNS ? halfLen : edge.roadHalfWidthM,
        label: edge.surface === 'cobblestone' ? 'COBBLESTONE' : 'TROLLEY RAIL',
      });
    }

    // Road center yellow line (two-way) or dashed white lane divider (one-way)
    const span = BLOCK_PITCH_M - INTERSECTION_SETBACK_M * 2;
    if (!edge.oneWay) {
      laneMarkers.push({
        x: cx,
        z: cz,
        halfWidthX: isNS ? 0.14 : span * 0.5,
        halfLengthZ: isNS ? span * 0.5 : 0.14,
        yawRad: 0,
        colorHex: 0xfacc15,
      });
    }

    // Dashed lane dividers for 2-lane edges
    if (edge.laneCount >= 2) {
      const dashCount = 7;
      for (let d = 0; d < dashCount; d += 1) {
        const t = (d + 0.5) / dashCount - 0.5;
        const offsetAlong = t * span;
        const offsets = edge.oneWay ? [0] : [-3.9, 3.9];
        for (const lat of offsets) {
          laneMarkers.push({
            x: cx + (isNS ? lat : offsetAlong),
            z: cz + (isNS ? offsetAlong : lat),
            halfWidthX: isNS ? 0.11 : 1.9,
            halfLengthZ: isNS ? 1.9 : 0.11,
            yawRad: 0,
            colorHex: 0xe2e8f0,
          });
        }
      }
    }
  }

  // Painted crosswalk stripes right outside intersections
  for (const node of graph.nodes) {
    for (const outIdx of node.outgoingEdgeIndices) {
      const e = graph.edges[outIdx];
      if (!e) continue;
      const dist = INTERSECTION_SETBACK_M - 1.1;
      const cx = node.x + e.dirX * dist;
      const cz = node.z + e.dirZ * dist;
      const stripes = e.isMajor ? 5 : 3;
      const spread = e.roadHalfWidthM * 1.6;
      for (let s = 0; s < stripes; s += 1) {
        const lat = (s / (stripes - 1) - 0.5) * spread;
        laneMarkers.push({
          x: cx + e.rightX * lat,
          z: cz + e.rightZ * lat,
          halfWidthX: Math.abs(e.dirZ) > 0.5 ? 0.42 : 1.35,
          halfLengthZ: Math.abs(e.dirZ) > 0.5 ? 1.35 : 0.42,
          yawRad: 0,
          colorHex: 0xf1f5f9,
        });
      }
    }
  }

  const thick = 2.0;
  const wallH = 3.2;
  const walls: WallDef[] = [
    ...signalMasts(graph),
    {
      id: 'city_wall_n',
      centerX: 0,
      centerZ: -HALF_EXTENT_M + 1,
      halfWidthX: HALF_EXTENT_M,
      heightM: wallH,
      halfLengthZ: thick * 0.5,
      yawRad: 0,
    },
    {
      id: 'city_wall_s',
      centerX: 0,
      centerZ: HALF_EXTENT_M - 1,
      halfWidthX: HALF_EXTENT_M,
      heightM: wallH,
      halfLengthZ: thick * 0.5,
      yawRad: 0,
    },
    {
      id: 'city_wall_w',
      centerX: -HALF_EXTENT_M + 1,
      centerZ: 0,
      halfWidthX: thick * 0.5,
      heightM: wallH,
      halfLengthZ: HALF_EXTENT_M,
      yawRad: 0,
    },
    {
      id: 'city_wall_e',
      centerX: HALF_EXTENT_M - 1,
      centerZ: 0,
      halfWidthX: thick * 0.5,
      heightM: wallH,
      halfLengthZ: HALF_EXTENT_M,
      yawRad: 0,
    },
  ];

  // Small cluster of destructible cones on a wide corner plaza to show physics durability policy
  const cones: ConeDef[] = [
    { id: 'city_cone_0', x: 10.5, z: -8 },
    { id: 'city_cone_1', x: 10.5, z: -11 },
    { id: 'city_cone_2', x: -10.5, z: 8 },
    { id: 'city_cone_3', x: -10.5, z: 11 },
  ];

  return {
    name: graph.name,
    halfExtentM: HALF_EXTENT_M,
    baseSurface: 'asphalt',
    spawnPos: { ...graph.spawnPos },
    spawnYawRad: graph.spawnYawRad,
    testBoxSpawnPos: { x: 24, y: 5.5, z: 24 },
    surfacePads,
    curbs: [],
    walls,
    cones,
    laneMarkers,
    buildings: graph.buildings,
  };
}

export const MINI_CITY_GRAPH: RoadGraph = buildRoadGraph(buildMiniCityDef());
export const MINI_CITY_WORLD_LAYOUT: WorldLayout = buildWorldLayoutFromGraph(MINI_CITY_GRAPH);
