import { visibility, type Target } from './sight';
import { ChaseCameraRig } from '../../src/renderer/camera-rig';
import type { RawInputFrame, VehicleSnapshot } from '../../src/shared/types';

function bytes(values: number[]) {
  const raw = new Uint8Array(new Float64Array(values).buffer);
  let data = '';
  for (let i = 0; i < raw.length; i += 16384)
    data += String.fromCharCode(...raw.subarray(i, i + 16384));
  return btoa(data);
}

export function trace(v: () => Readonly<VehicleSnapshot>, targets: () => Target[]) {
  const inputs: number[] = [],
    states: number[] = [];
  const sight: ReturnType<typeof visibility>[] = [];
  let frame = 0;
  let camera: ChaseCameraRig['camera'];
  const update = ChaseCameraRig.prototype.update;
  ChaseCameraRig.prototype.update = function (...args) {
    camera = this.camera;
    update.apply(this, args);
    if (++frame % 5 === 0) sight.push(visibility(camera, v(), targets()));
  };
  window.artTrace = async () => {
    const vehicle = v();
    const hash = await crypto.subtle.digest('SHA-256', new Float64Array(states));
    return {
      sight,
      inputs: bytes(inputs),
      trajectory: Array.from(new Uint8Array(hash)),
      camera: [camera.fov, ...camera.matrixWorld.elements],
      vehicle,
    };
  };
  return (input: RawInputFrame) => {
    inputs.push(
      input.throttle,
      input.brake,
      input.steer,
      input.handbrake,
      input.mouseSteerNorm,
      input.freelookYaw,
      input.freelookPitch,
      +input.isDigitalSteer,
      input.gearShiftRequest,
    );
    const s = v(),
      p = s.position,
      q = s.rotation;
    states.push(
      s.tick,
      p.x,
      p.y,
      p.z,
      q.x,
      q.y,
      q.z,
      q.w,
      s.speedMs,
      s.yawRateRadS,
      s.totalCollisions,
      s.lastImpulseNs,
    );
    for (const w of s.wheels)
      states.push(+w.grounded, w.normalLoadN, w.slipRatio, w.slipAngleRad, w.suspensionLength);
  };
}
declare global {
  interface Window {
    artTrace: () => Promise<{
      sight: ReturnType<typeof visibility>[];
      inputs: string;
      trajectory: number[];
      camera: number[];
      vehicle: Readonly<VehicleSnapshot>;
    }>;
  }
}
