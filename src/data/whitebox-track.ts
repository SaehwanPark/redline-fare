import type { ConeDef, CurbDef, LaneMarkerDef, WallDef, WorldLayout } from '../shared/world-layout';

function createPerimeterWalls(halfExtent: number): WallDef[] {
  const wallH = 2.6;
  const thick = 2.0;
  return [
    {
      id: 'wall_north',
      centerX: 0,
      centerZ: -halfExtent + thick * 0.5,
      halfWidthX: halfExtent,
      heightM: wallH,
      halfLengthZ: thick * 0.5,
      yawRad: 0,
    },
    {
      id: 'wall_south',
      centerX: 0,
      centerZ: halfExtent - thick * 0.5,
      halfWidthX: halfExtent,
      heightM: wallH,
      halfLengthZ: thick * 0.5,
      yawRad: 0,
    },
    {
      id: 'wall_west',
      centerX: -halfExtent + thick * 0.5,
      centerZ: 0,
      halfWidthX: thick * 0.5,
      heightM: wallH,
      halfLengthZ: halfExtent,
      yawRad: 0,
    },
    {
      id: 'wall_east',
      centerX: halfExtent - thick * 0.5,
      centerZ: 0,
      halfWidthX: thick * 0.5,
      heightM: wallH,
      halfLengthZ: halfExtent,
      yawRad: 0,
    },
  ];
}

function createDistanceMarkers(): LaneMarkerDef[] {
  const markers: LaneMarkerDef[] = [];
  // Center dashed line along the main acceleration straight (z: 100..-140)
  for (let z = 100; z >= -140; z -= 10) {
    markers.push({
      x: 0,
      z,
      halfWidthX: 0.14,
      halfLengthZ: 2.2,
      yawRad: 0,
      colorHex: 0xfacc15,
    });
  }
  // Transverse distance strips every 30m for visual speed cue
  for (let z = 60; z >= -120; z -= 30) {
    markers.push({
      x: 0,
      z,
      halfWidthX: 11.0,
      halfLengthZ: 0.25,
      yawRad: 0,
      colorHex: 0xe5e7eb,
    });
  }
  // Side borders for main straight
  markers.push(
    { x: -11.5, z: -20, halfWidthX: 0.18, halfLengthZ: 120, yawRad: 0, colorHex: 0xf3f4f6 },
    { x: 11.5, z: -20, halfWidthX: 0.18, halfLengthZ: 120, yawRad: 0, colorHex: 0xf3f4f6 },
  );
  // Subtle skidpad ring around (0, -20) for constant-radius cornering reference
  const ringSegments = 24;
  const ringRadius = 62;
  for (let i = 0; i < ringSegments; i += 1) {
    const angle = (i / ringSegments) * Math.PI * 2;
    const x = Math.cos(angle) * ringRadius;
    const z = -20 + Math.sin(angle) * ringRadius;
    markers.push({
      x,
      z,
      halfWidthX: 0.2,
      halfLengthZ: 3.4,
      yawRad: -angle,
      colorHex: 0x38bdf8,
    });
  }
  return markers;
}

function createCones(): ConeDef[] {
  const cones: ConeDef[] = [];
  // Slalom row along the eastern lane
  for (let i = 0; i < 8; i += 1) {
    cones.push({
      id: `slalom_cone_${i}`,
      x: 112 + (i % 2 === 0 ? -4 : 4),
      z: 60 - i * 20,
    });
  }
  // Surface pad entry gates
  cones.push(
    { id: 'pad_gate_cobble_l', x: 18, z: 52 },
    { id: 'pad_gate_cobble_r', x: 46, z: 52 },
    { id: 'pad_gate_rail_l', x: -46, z: 52 },
    { id: 'pad_gate_rail_r', x: -18, z: 52 },
  );
  return cones;
}

const CURBS: readonly CurbDef[] = [
  // Low concrete test curbs to validate anti-flip damping and suspension bump
  {
    id: 'curb_east_1',
    centerX: 13.4,
    centerZ: 10,
    halfWidthX: 0.75,
    heightM: 0.14,
    halfLengthZ: 16,
    yawRad: 0,
  },
  {
    id: 'curb_west_1',
    centerX: -13.4,
    centerZ: -35,
    halfWidthX: 0.75,
    heightM: 0.14,
    halfLengthZ: 16,
    yawRad: 0,
  },
  // Angled kerb strip on the outer high-speed test lane
  {
    id: 'curb_chicane_1',
    centerX: 74,
    centerZ: -10,
    halfWidthX: 1.0,
    heightM: 0.15,
    halfLengthZ: 22,
    yawRad: 0.12,
  },
  {
    id: 'curb_chicane_2',
    centerX: -74,
    centerZ: -10,
    halfWidthX: 1.0,
    heightM: 0.15,
    halfLengthZ: 22,
    yawRad: -0.12,
  },
  // Wide speed bump strip north of the straight
  {
    id: 'curb_speed_bump',
    centerX: 0,
    centerZ: -145,
    halfWidthX: 12,
    heightM: 0.12,
    halfLengthZ: 1.4,
    yawRad: 0,
  },
];

export const WHITEBOX_TEST_TRACK: WorldLayout = {
  name: 'Redline Fare Whitebox Test Track',
  halfExtentM: 200,
  baseSurface: 'asphalt',
  spawnPos: { x: 0, y: 0.85, z: 80 },
  spawnYawRad: 0,
  testBoxSpawnPos: { x: 10, y: 5.5, z: 62 },
  surfacePads: [
    {
      id: 'pad_cobblestone_east',
      surface: 'cobblestone',
      centerX: 32,
      centerZ: -20,
      halfWidthX: 14,
      halfLengthZ: 70,
      label: 'COBBLESTONE (0.78)',
    },
    {
      id: 'pad_trolley_west',
      surface: 'trolley_rail',
      centerX: -32,
      centerZ: -20,
      halfWidthX: 14,
      halfLengthZ: 70,
      label: 'TROLLEY RAIL (0.55)',
    },
    {
      id: 'pad_cobblestone_cross',
      surface: 'cobblestone',
      centerX: 0,
      centerZ: -165,
      halfWidthX: 46,
      halfLengthZ: 12,
      label: 'COBBLESTONE STRIP (0.78)',
    },
    {
      id: 'pad_trolley_cross',
      surface: 'trolley_rail',
      centerX: -96,
      centerZ: -20,
      halfWidthX: 12,
      halfLengthZ: 60,
      label: 'WET RAIL (0.55)',
    },
  ],
  curbs: CURBS,
  walls: createPerimeterWalls(200),
  cones: createCones(),
  laneMarkers: createDistanceMarkers(),
};
