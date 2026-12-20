import type { CurbAnchor } from '../shared/road-graph';
import type { SurfaceTag } from '../shared/types';
import type { ConeDef, LaneMarkerDef, WorldLayout } from '../shared/world-layout';
import { WHITEBOX_TEST_TRACK } from './whitebox-track';

export const CENTER_SEED = 20261219;
export const sections = [
  'launch',
  'brake',
  'slalom',
  'turns',
  'bends',
  'mixed',
  'platform',
] as const;
export type Section = (typeof sections)[number];
export type PracticeSurface = SurfaceTag | 'course';
export interface Gate {
  x: number;
  z: number;
  section: Section;
  radius: number;
}
export const start = { x: 210, z: 290 };
export const limits: Record<Section, number> = {
  launch: 65,
  brake: 65,
  slalom: 38,
  turns: 40,
  bends: 42,
  mixed: 45,
  platform: 45,
};
export const gates: Gate[] = [];
function add(section: Section, radius: number, ...points: [number, number][]) {
  for (const [x, z] of points) gates.push({ x, z, section, radius });
}
add('launch', 6, [210, 190]);
add('brake', 9, [210, 145]);
add('slalom', 3.2, [205, 109], [215, 74], [205, 39], [215, 4], [205, -31], [215, -66], [210, -93]);
add('turns', 6, [210, -116], [203, -133], [186, -140], [114, -140], [97, -147], [90, -164]);
add(
  'bends',
  6,
  [90, -187],
  [84, -207],
  [65, -227],
  [59, -247],
  [65, -267],
  [84, -287],
  [90, -307],
  [83, -324],
  [66, -331],
);
add('mixed', 6, [10, -331], [-55, -331], [-120, -331], [-185, -331]);
add('platform', 5, [-280, -331]);
export const platform: CurbAnchor = {
  id: 'platform',
  name: 'Terminal',
  edgeId: 'track',
  edgeIndex: 0,
  laneIndex: 0,
  tAlongEdge: 1,
  pos: { x: -280, y: 0, z: -331 },
  yawRad: Math.PI / 2,
  dirX: -1,
  dirZ: 0,
  rightX: 0,
  rightZ: -1,
  lengthM: 9,
  widthM: 5,
  district: 'center_city',
};

export function sectionSpawn(section: Section) {
  if (section === 'launch') return { ...start, yaw: 0 };
  if (section === 'brake') return { x: 210, z: 220, yaw: 0 };
  const index = gates.findIndex((g) => g.section === section);
  const prev = gates[index - 1]!,
    next = gates[index]!;
  return { x: prev.x, z: prev.z, yaw: Math.atan2(prev.x - next.x, prev.z - next.z) };
}

export function skillsLayout(surface: PracticeSurface = 'course'): WorldLayout {
  const laneMarkers: LaneMarkerDef[] = [],
    cones: ConeDef[] = [];
  let prev = start;
  for (const gate of gates) {
    const { x, z, section, radius } = gate;
    const yawRad = Math.atan2(prev.x - x, prev.z - z);
    const count = Math.ceil(Math.hypot(x - prev.x, z - prev.z) / 5);
    const nx = Math.cos(yawRad),
      nz = -Math.sin(yawRad);
    for (let i = 0; i < count; i++) {
      const px = prev.x + ((x - prev.x) * i) / count,
        pz = prev.z + ((z - prev.z) * i) / count;
      for (const d of [-6, 0, 6])
        laneMarkers.push({
          x: px + d * nx,
          z: pz + d * nz,
          yawRad,
          halfWidthX: d ? 0.11 : 0.17,
          halfLengthZ: d ? 2.5 : 1.35,
          colorHex: d ? 0xedf4ff : 0x29e4ee,
        });
    }
    for (const side of [-1, 1]) {
      const offset = (radius + 0.65) * side;
      if (section !== 'brake' && section !== 'platform')
        cones.push({ id: 'gate_' + cones.length, x: x + offset * nx, z: z + offset * nz });
    }
    const box = section === 'brake' || section === 'platform';
    laneMarkers.push({
      x,
      z,
      yawRad,
      halfWidthX: box ? 3 : radius,
      halfLengthZ: box ? (section === 'brake' ? 9 : 4.5) : 0.32,
      colorHex: box ? 0xfcb447 : 0x41e6ae,
    });
    prev = gate;
  }
  const size = 380;
  return {
    ...WHITEBOX_TEST_TRACK,
    name: 'Redline Driving Center',
    halfExtentM: size,
    spawnPos: { ...start, y: 0.85 },
    baseSurface: surface === 'course' ? 'asphalt' : surface,
    walls: WHITEBOX_TEST_TRACK.walls.map((w) => ({
      ...w,
      centerX: Math.sign(w.centerX) * (size - 1),
      centerZ: Math.sign(w.centerZ) * (size - 1),
      halfWidthX: w.halfWidthX > 1 ? size : 1,
      halfLengthZ: w.halfLengthZ > 1 ? size : 1,
    })),
    curbs: [],
    cones,
    laneMarkers,
    surfacePads:
      surface === 'course'
        ? [
            {
              id: 'stones',
              surface: 'cobblestone',
              centerX: -20,
              centerZ: -331,
              halfWidthX: 46,
              halfLengthZ: 11,
              label: 'COBBLESTONE',
            },
            {
              id: 'rails',
              surface: 'trolley_rail',
              centerX: -133,
              centerZ: -331,
              halfWidthX: 46,
              halfLengthZ: 11,
              label: 'TROLLEY RAIL',
            },
          ]
        : [],
  };
}
