import {
  cloneVehiclePreset,
  VEHICLE_PRESET_ORDER,
  VEHICLE_PRESETS,
  type VehicleId,
  type VehiclePreset,
} from './presets';
import type { MountainModel, MountainSpec } from './types';

export type MountainCar = VehicleId | MountainModel;

interface Stock {
  base: VehicleId;
  name: string;
  color: number;
  // Published dimensions in millimetres. Use separate tracks for the staggered wheel rig.
  body: readonly [number, number, number];
  wheelbase: number;
  tracks: readonly [number, number];
  tyre: readonly [number, number, number];
  frontTyre?: readonly [number, number, number];
  mass: number;
  brakeForceN?: number;
  engine: MountainSpec['engine'];
  position: MountainSpec['position'];
  driven: MountainSpec['driven'];
  frontWeight: number;
  cg: number;
  curve: readonly (readonly [number, number])[];
  gears: readonly [number, number, number, number, number];
  final: number;
  reverse: number;
  efficiency: number;
  shift: readonly [number, number];
  spring: number;
  mu: number;
  drag: number;
  version: number;
}
const specs: Record<MountainModel, Stock> = {
  gc8: {
    base: 'awd_rally',
    name: 'Impreza WRX STi VI · GC8',
    color: 0x1449bd,
    body: [4350, 1690, 1405],
    wheelbase: 2520,
    tracks: [1470, 1460],
    tyre: [205, 50, 16],
    mass: 1270,
    engine: 'boxer4',
    position: 'front',
    driven: 'all',
    frontWeight: 0.59,
    cg: 0.49,
    curve: [
      [850, 144],
      [2400, 225],
      [4000, 353],
      [5500, 332],
      [6500, 302.64],
      [7200, 242],
      [7950, 0],
    ],
    gears: [3.166, 1.882, 1.296, 0.972, 0.738],
    final: 4.444,
    reverse: 3.333,
    efficiency: 0.86,
    shift: [7000, 3250],
    spring: 41700,
    mu: 1.09,
    drag: 0.65,
    version: 1,
  },
  evo6: {
    base: 'awd_rally',
    name: 'Lancer Evolution VI GSR',
    color: 0xe5e7e8,
    body: [4350, 1770, 1415],
    wheelbase: 2510,
    tracks: [1510, 1505],
    tyre: [225, 45, 17],
    mass: 1360,
    engine: 'inline4',
    position: 'front',
    driven: 'all',
    frontWeight: 0.6,
    cg: 0.53,
    curve: [
      [850, 158],
      [2100, 256],
      [3000, 373],
      [4750, 354],
      [5800, 327],
      [6500, 302.64],
      [7200, 241],
      [7800, 0],
    ],
    gears: [2.785, 1.95, 1.407, 1.031, 0.761],
    final: 4.529,
    reverse: 3.416,
    efficiency: 0.86,
    shift: [6950, 3100],
    spring: 43200,
    mu: 1.12,
    drag: 0.73,
    version: 1,
  },
  r32: {
    base: 'fr_coupe',
    name: 'Skyline GT-R · BNR32',
    color: 0x4a5263,
    body: [4545, 1755, 1340],
    wheelbase: 2615,
    tracks: [1480, 1480],
    tyre: [225, 50, 16],
    mass: 1430,
    engine: 'inline6',
    position: 'front',
    driven: 'all',
    frontWeight: 0.59,
    cg: 0.51,
    curve: [
      [850, 147],
      [2300, 232],
      [3500, 305],
      [4400, 353],
      [5600, 327],
      [6800, 289.29],
      [7600, 232],
      [8200, 0],
    ],
    gears: [3.214, 1.925, 1.302, 1, 0.752],
    final: 4.111,
    reverse: 3.369,
    efficiency: 0.86,
    shift: [7270, 3300],
    spring: 44200,
    mu: 1.07,
    drag: 0.7,
    version: 1,
  },
  ae86: {
    base: 'fr_grand',
    name: 'Trueno GT APEX · AE86',
    color: 0xc62e21,
    body: [4205, 1625, 1335],
    wheelbase: 2400,
    tracks: [1355, 1345],
    tyre: [185, 70, 13],
    mass: 940,
    engine: 'inline4',
    position: 'front',
    driven: 'rear',
    frontWeight: 0.53,
    cg: 0.48,
    curve: [
      [850, 78],
      [2350, 116],
      [3700, 134],
      [5200, 149.06],
      [6000, 144.2],
      [6600, 138.33],
      [7200, 115],
      [7750, 0],
    ],
    gears: [3.587, 2.022, 1.384, 1, 0.861],
    final: 4.3,
    reverse: 3.484,
    efficiency: 0.88,
    shift: [6830, 3200],
    spring: 30400,
    mu: 0.99,
    drag: 0.62,
    version: 1,
  },
  nsx: {
    base: 'fr_coupe',
    name: 'NSX · NA1',
    color: 0xf4bd17,
    body: [4430, 1810, 1170],
    wheelbase: 2530,
    tracks: [1510, 1530],
    tyre: [225, 50, 16],
    frontTyre: [205, 50, 15],
    mass: 1350,
    brakeForceN: 9750,
    engine: 'v6',
    position: 'mid',
    driven: 'rear',
    frontWeight: 0.42,
    cg: 0.46,
    curve: [
      [800, 138],
      [2300, 222],
      [3950, 259],
      [5400, 294.2],
      [6200, 276],
      [7300, 269.48],
      [7900, 222],
      [8400, 0],
    ],
    gears: [3.071, 1.952, 1.4, 1.033, 0.771],
    final: 4.062,
    reverse: 3.186,
    efficiency: 0.9,
    shift: [7600, 3650],
    spring: 43900,
    mu: 1.09,
    drag: 0.57,
    version: 1,
  },
};

// Keep the ordinary rig class for body construction and starter allocation.
// Replay, measurements and sound use the independent fixed specification.
function build(id: MountainModel): VehiclePreset {
  const s = specs[id];
  const p = cloneVehiclePreset(VEHICLE_PRESETS[s.base]);
  const [length, width, height] = s.body;
  const [mm, aspect, rim] = s.tyre;
  const wheelbase = s.wheelbase / 1000;
  p.mountain = {
    id,
    version: s.version,
    physics: 5,
    engine: s.engine,
    position: s.position,
    driven: s.driven,
    cylinders: s.engine === 'inline6' || s.engine === 'v6' ? 6 : 4,
    frontWeight: s.frontWeight,
    cgHeightM: s.cg,
    heightM: height / 1000,
    tyreWidthM: mm / 1000,
    ...(s.frontTyre
      ? {
          frontTyre: {
            width: s.frontTyre[0] / 1000,
            radius: ((s.frontTyre[0] * s.frontTyre[1]) / 100 + s.frontTyre[2] * 12.7) / 1000,
            frontTrack: s.tracks[0] / 1000,
            rearTrack: s.tracks[1] / 1000,
          },
        }
      : {}),
  };
  p.name = s.name;
  p.description = s.name + ' · 5MT';
  p.massKg = s.mass;
  p.halfLengthM = length / 2000;
  p.halfWidthM = width / 2000;
  p.halfHeightM = s.position === 'mid' ? 0.34 : 0.4;
  p.frontAxleZM = p.rearAxleZM = wheelbase / 2;
  p.halfTrackM = (s.tracks[0] + s.tracks[1]) / 4000;
  p.wheelRadiusM = ((mm * aspect) / 100 + rim * 12.7) / 1000;
  p.comOffsetZM = wheelbase * (0.5 - s.frontWeight);
  p.suspension.springRateNm = s.spring;
  const rest =
    p.wheelRadiusM +
    p.halfHeightM -
    0.08 +
    p.suspension.restLengthM -
    (s.mass * 9.81) / (4 * s.spring);
  p.comOffsetYM = s.cg - rest;
  p.brakeForceMaxN = s.brakeForceN ?? Math.round(13.8 * s.mass);
  p.frontBrakeBias = Math.min(0.68, s.frontWeight + 0.09);
  p.bodyColorHex = s.color;
  p.dragAreaCdA = s.drag;
  p.rollingResistanceN = Math.round(0.15 * s.mass);
  p.tire.peakMu = s.mu;
  p.tire.refWheelLoadN = (s.mass * 9.81) / 4;
  p.drivetrain = {
    type: s.driven === 'all' ? 'AWD' : s.position === 'mid' ? 'MR' : 'FR',
    frontTorqueSplit: s.driven === 'all' && id !== 'r32' ? 0.5 : 0,
    activeCenter: id === 'r32',
    peakTorqueNm: Math.max(...s.curve.map((point) => point[1])),
    torqueCurve: s.curve,
    idleRpm: s.curve[0]![0],
    maxRpm: s.curve.at(-1)![0],
    redlineRpm: s.shift[0] + 300,
    upshiftRpm: s.shift[0],
    downshiftRpm: s.shift[1],
    gearRatios: s.gears,
    reverseRatio: s.reverse,
    finalDriveRatio: s.final,
    drivetrainEfficiency: s.efficiency,
    liftOffOversteerFactor: 0.14,
  };
  return p;
}

export const mountainModels = Object.keys(specs) as MountainModel[];
export const mountainOrder: readonly MountainCar[] = [...VEHICLE_PRESET_ORDER, ...mountainModels];
const fleet = new Map<MountainCar, VehiclePreset>();
for (const id of VEHICLE_PRESET_ORDER) fleet.set(id, VEHICLE_PRESETS[id]);
for (const id of mountainModels) fleet.set(id, build(id));
export function mountainPreset(id: MountainCar) {
  const car = fleet.get(id);
  if (!car) throw RangeError('Unknown mountain car');
  return car;
}
