import { Vector3 } from 'three';
import { ChaseCameraRig } from '../../src/renderer/camera-rig';
import { RendererController } from '../../src/renderer/renderer-controller';
import { createNpcRenderBuffer } from '../../src/shared/phase2-types';

export interface Example {
  added: boolean;
  presetId: string;
  tick: number;
  seed: number;
  x: number;
  z: number;
  rotation: { x: number; y: number; z: number; w: number };
  nx: number;
  ny: number;
  nz: number;
  yaw: number;
  length: number;
  width: number;
  height: number;
  eye: number[];
  q: number[];
  fov: number;
  dist: number;
}

declare global {
  interface Window {
    drawExample: (sample: Example, mode: 'empty' | 'hidden' | 'control', night: boolean) => number;
  }
}
let sample: Example | undefined;
const update = ChaseCameraRig.prototype.update;
ChaseCameraRig.prototype.update = function (...args) {
  if (!sample) return update.apply(this, args);
  this.camera.position.fromArray(sample.eye);
  this.camera.quaternion.fromArray(sample.q);
  this.camera.fov = sample.fov;
  this.camera.updateProjectionMatrix();
};
const draw = RendererController.prototype.renderFrame;
RendererController.prototype.renderFrame = function (...args) {
  const result = draw.apply(this, args);
  const city = args[8];
  if (city && city.titleTime === undefined)
    window.drawExample = (s, mode, night) => {
      sample = s;
      const position = { ...args[0].position, x: s.x, z: s.z };
      const npcs = createNpcRenderBuffer(1);
      npcs.count = mode === 'empty' ? 0 : 1;
      const ahead = new Vector3(0, 0, -1).applyQuaternion(this['cameraRig'].camera.quaternion);
      npcs.posX[0] = mode === 'control' ? s.eye[0]! + ahead.x * 18 : s.nx;
      npcs.posZ[0] = mode === 'control' ? s.eye[2]! + ahead.z * 18 : s.nz;
      npcs.posY[0] = s.ny;
      npcs.yawRad[0] = s.yaw;
      npcs.lengthM[0] = s.length;
      npcs.widthM[0] = s.width;
      npcs.heightM[0] = s.height;
      npcs.archetypeCode[0] = s.length > 6 ? 1 : 0;
      npcs.colorHex[0] = 0xff3010;
      npcs.brakeOn[0] = 1;
      npcs.blinkerCode[0] = 3;
      this['lightStage'] = undefined;
      // Several renders share one frozen animation frame. WebGPU counts
      // submissions cumulatively until the animation clock advances.
      const prior = this['renderer'].getDrawCalls();
      const snapshot = structuredClone(args[0]);
      for (const wheel of snapshot.wheels) wheel.grounded = false;
      const r = draw.call(
        this,
        {
          ...snapshot,
          position,
          prevPosition: position,
          rotation: s.rotation,
          prevRotation: s.rotation,
        },
        1,
        0,
        16,
        0,
        args[5],
        args[6],
        0,
        {
          ...city,
          npcs,
          guidePoints: [],
          troubles: [],
          timeOfDay: night ? 'late_night' : 'midday',
        },
      );
      return r.backendName === 'WebGL2' ? r.drawCalls : r.drawCalls - prior;
    };
  return result;
};
