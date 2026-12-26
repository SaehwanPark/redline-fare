import type { PerspectiveCamera } from 'three';
import type { VehiclePreset } from '../../../src/shared/presets';
import type { BuiltVehicleMeshes } from '../../../src/renderer/vehicle-rig';
import type { VehicleSnapshot } from '../../../src/shared/types';
import { road } from './road';
import { horizon } from './horizon';
import { optical } from './optical';
import { support } from './support';
import { fixed } from './fixed';
import { aligned } from './aligned';

interface Setup {
  p: Readonly<VehiclePreset>;
  v: Readonly<VehicleSnapshot>;
  vehicle: BuiltVehicleMeshes;
  grade: number;
  t: number;
  aspect: number;
}
export type Framing = (source: Setup) => {
  back: number;
  height: number;
  aim: number;
  focus: number;
  degrees: number;
};
const samples = { optical, support, road, horizon, fixed, aligned };
export type Option = keyof typeof samples | 'far' | 'near';
export function preview(mode: Option, camera: PerspectiveCamera, setup: Setup) {
  if (mode === 'far' || mode === 'near') return;
  const { v, grade } = setup;
  const { back, height, aim, focus, degrees } = samples[mode](setup);
  const pos = v.position;
  const q = v.rotation;
  const yaw = Math.atan2(2 * (q.w * q.y + q.z * q.x), 1 - 2 * (q.y * q.y + q.x * q.x));
  const x = Math.sin(yaw),
    z = Math.cos(yaw);
  camera.position.set(pos.x + back * x, pos.y + height - back * grade, pos.z + back * z);
  camera.lookAt(pos.x - focus * x, pos.y + aim + focus * grade, pos.z - focus * z);
  camera.fov = degrees;
  camera.updateProjectionMatrix();
}
