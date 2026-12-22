import { streetCost } from './street-submissions';
import { reflectionProbe } from './reflection-probe';
import { steadyProbe } from './steady-probe';
import { drsProbe } from './drs-probe';
import { lightProbe } from './light-probe';
import { visibility, type Target } from './sight';
import { ChaseCameraRig } from '../../src/renderer/camera-rig';
import { RendererController } from '../../src/renderer/renderer-controller';
import type { BuiltVehicleMeshes } from '../../src/renderer/vehicle-rig';
import type { Object3D } from 'three';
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
  const precise = new URLSearchParams(location.search).has('mesh');
  let vehicle: BuiltVehicleMeshes;
  const lights = new URLSearchParams(location.search).has('lights');
  const coverage = new URLSearchParams(location.search).has('coverage');
  const steady = new URLSearchParams(location.search).has('steady');
  const reflect = new URLSearchParams(location.search).has('reflections');
  if (precise || lights || coverage || steady || reflect) {
    const active: { controller?: RendererController } = {};
    if (reflect) {
      window.artReflections = reflectionProbe(() => active.controller!, v);
      window.artStreetCost = () => streetCost(active.controller!);
    }
    if (steady) window.artSteady = steadyProbe(() => active.controller!, v);
    if (coverage) window.artCoverage = drsProbe(() => active.controller!);
    if (lights) window.artLights = lightProbe(() => active.controller!);
    const render = RendererController.prototype.renderFrame;
    RendererController.prototype.renderFrame = function (...args) {
      active.controller = this;
      vehicle = this['built'].vehicle;
      return render.apply(this, args);
    };
  }
  function visibleParts() {
    const parts: Object3D[] = [];
    // Capture after the interpolated root, panel tilt and independent wheel
    // pivots have been positioned but before scene rendering updates matrices.
    for (const group of [vehicle.root, ...vehicle.wheelPivots]) {
      group.updateWorldMatrix(true, true);
      group.traverseVisible((o) => {
        if (o.type === 'Mesh') parts.push(o);
      });
    }
    if (!parts.length) throw Error('No visible chase vehicle');
    return parts;
  }
  const update = ChaseCameraRig.prototype.update;
  ChaseCameraRig.prototype.update = function (...args) {
    camera = this.camera;
    update.apply(this, args);
    if (++frame % 5 === 0)
      sight.push(visibility(camera, v(), targets(), precise ? visibleParts() : undefined));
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
