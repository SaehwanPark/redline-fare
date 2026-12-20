import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import type { Disposable } from '../src/renderer/mesh-batch';
import { buildVehicleMeshes, updateSignalLights } from '../src/renderer/vehicle-rig';
import { VEHICLE_PRESETS } from '../src/shared/presets';

// Only the plate and tyre contact texture need a canvas. Exercise the real
// Three.js transforms and materials without a renderer or a physics import.
it('keeps all four wheel mounts and independent light signals through garage changes', () => {
  const ctx = {
    fillRect() {},
    fillText() {},
    putImageData() {},
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  };
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) });
  const resources: Disposable[] = [];
  try {
    const car = buildVehicleMeshes(VEHICLE_PRESETS.ff_compact, resources);
    const direction = new THREE.Vector3();
    const wheels = new Set<THREE.BufferGeometry>();
    for (const p of Object.values(VEHICLE_PRESETS)) {
      car.applyDimensions(p);
      expect(car.footprint.toArray()).toEqual([2 * p.halfWidthM, 2 * p.halfLengthM]);
      for (const [i, pivot] of car.wheelPivots.entries()) {
        const sign = i % 2 === 0 ? -1 : 1;
        expect(car.wheelOffsets[i]!.toArray()).toEqual([
          sign * p.halfTrackM,
          -p.halfHeightM + 0.08 - p.suspension.restLengthM,
          i < 2 ? -p.frontAxleZM : p.rearAxleZM,
        ]);
        expect(pivot.scale.y * 0.317).toBeCloseTo(p.wheelRadiusM);
        const spinner = car.wheelSpinners[i]!;
        expect(spinner.parent).toBe(pivot);
        const mesh = spinner.children[0] as THREE.Mesh;
        wheels.add(mesh.geometry);
        spinner.rotation.x = -1.77;
        pivot.updateMatrixWorld();
        direction.set(1, 0, 0).transformDirection(mesh.matrixWorld);
        expect(direction.x).toBeCloseTo(sign, 6);
      }
      const signals = {
        brakingLightsOn: true,
        reverseLightsOn: false,
        hazardLightsOn: true,
        simTimeSec: 0,
      };
      updateSignalLights(car, signals);
      expect([
        car.brakeMat.emissiveIntensity,
        car.hazardMat.emissiveIntensity,
        car.reverseMat.emissiveIntensity,
      ]).toEqual([2.6, 2.8, 0]);
      updateSignalLights(car, {
        ...signals,
        brakingLightsOn: false,
        reverseLightsOn: true,
        simTimeSec: 0.25,
      });
      expect([
        car.brakeMat.emissiveIntensity,
        car.hazardMat.emissiveIntensity,
        car.reverseMat.emissiveIntensity,
      ]).toEqual([0.15, 0, 2.2]);
    }
    expect(wheels.size).toBe(1);
  } finally {
    for (const resource of resources) resource.dispose();
    vi.unstubAllGlobals();
  }
});
