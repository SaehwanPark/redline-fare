import { CircuitContact } from '../src/renderer/circuit-contact';
import { TrackPosition, parseTrack, trackRotation } from '../src/shared/circuit/track';
import lab from '../dev/circuit/lab.json';
import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import type { Disposable } from '../src/renderer/mesh-batch';
import { buildVehicleMeshes, updateSignalLights } from '../src/renderer/vehicle-rig';
import { VEHICLE_PRESETS } from '../src/shared/presets';

// Only the plate and tyre contact texture need a canvas. Exercise the real
// Three.js transforms and materials without a renderer or a physics import.
function mockTextures() {
  const ctx = {
    fillRect() {},
    fillText() {},
    putImageData() {},
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  };
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) });
}

it('keeps all four wheel mounts and independent light signals through garage changes', () => {
  mockTextures();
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
    expect(wheels.size).toBe(Object.keys(VEHICLE_PRESETS).length);
  } finally {
    for (const resource of resources) resource.dispose();
    vi.unstubAllGlobals();
  }
});

it('rests on the start plane before tick one without grounding airborne wheels', () => {
  mockTextures();
  const resources: Disposable[] = [];
  try {
    const car = buildVehicleMeshes(VEHICLE_PRESETS.ff_compact, resources);
    const wheels = car.wheelOffsets.map(() => ({
      grounded: false,
      suspensionLength: 0.4,
      worldPos: new THREE.Vector3(),
      contactNormal: new THREE.Vector3(),
      steerAngleRad: 0,
      spinAngleRad: 0,
    }));
    for (const spec of Object.values(VEHICLE_PRESETS)) {
      car.applyDimensions(spec);
      car.root.rotation.y = Math.PI / 3;
      car.root.position.y = spec.wheelRadiusM - car.wheelOffsets[0]!.y - 0.08;
      car.positionWheels(wheels, true);
      for (const p of car.wheelPivots) expect(p.position.y).toBeCloseTo(spec.wheelRadiusM, 7);
      expect(car.tyreShadows.geometry.drawRange.count).toBe(24);
      const corners = car.tyreShadows.geometry.getAttribute('position');
      for (let i = 0; i < corners.count; i++) expect(corners.getY(i)).toBeCloseTo(0.009, 6);

      car.positionWheels(wheels);
      expect(car.tyreShadows.visible).toBe(false);
      expect(car.wheelPivots[0]!.position.y).toBeCloseTo(spec.wheelRadiusM - 0.08, 7);
      car.root.position.y += 0.25;
      car.positionWheels(wheels, true);
      expect(car.tyreShadows.visible).toBe(false);
      expect(wheels.every((w) => !w.grounded && w.suspensionLength === 0.4)).toBe(true);
    }
  } finally {
    for (const r of resources) r.dispose();
    vi.unstubAllGlobals();
  }
});

it('keeps the tyre centres on their suspension axes and the shadow tangent to a bank', () => {
  mockTextures();
  const resources: Disposable[] = [];
  try {
    const spec = VEHICLE_PRESETS.rr_classic;
    const car = buildVehicleMeshes(spec, resources, true);
    const track = parseTrack(lab, 'lab');
    const index = track.points.findIndex((p) => Math.abs(p.bank) > 0.15);
    const loc = new TrackPosition(track, index);
    const p = track.points[index]!;
    loc.s = p.s;
    car.root.position.set(5, 7, 11);
    car.root.quaternion.copy(trackRotation(p));
    const normal = new THREE.Vector3(0, 1, 0).applyQuaternion(car.root.quaternion);
    car.root.rotateX(0.04);
    car.root.rotateZ(-0.07);
    new CircuitContact().align(car.blobShadow.quaternion, car.root.quaternion, loc);
    const shadowUp = new THREE.Vector3(0, 1, 0).applyQuaternion(car.blobShadow.quaternion);
    expect(shadowUp.distanceTo(normal)).toBeLessThan(1e-6);
    const inverse = car.root.quaternion.clone().invert();
    const wheels = car.wheelOffsets.map((offset, i) => {
      const travel = 0.025 + i * 0.015;
      const pos = offset.clone();
      pos.y += travel;
      pos.applyQuaternion(car.root.quaternion).add(car.root.position);
      // Start the measured contact behind the mount, as on a moving car.
      const tangent = new THREE.Vector3(0, 0, 0.23).applyQuaternion(car.blobShadow.quaternion);
      const worldPos = pos.add(tangent).addScaledVector(normal, -spec.wheelRadiusM);
      worldPos.y += spec.wheelRadiusM;
      return {
        grounded: true,
        contactNormal: normal,
        worldPos,
        suspensionLength: spec.suspension.restLengthM - travel,
        steerAngleRad: i < 2 ? 0.35 : 0,
        spinAngleRad: 1.23,
      };
    });
    car.positionWheels(wheels);
    expect(car.tyreShadows.geometry.drawRange.count).toBe(24);
    for (const [i, pivot] of car.wheelPivots.entries()) {
      const travel = 0.025 + i * 0.015;
      expect(
        new THREE.Vector3(0, 1, 0).applyQuaternion(pivot.quaternion).distanceTo(normal),
      ).toBeLessThan(1e-6);
      const local = pivot.position.clone().sub(car.root.position).applyQuaternion(inverse);
      local.y -= travel;
      expect(local.distanceTo(car.wheelOffsets[i]!)).toBeLessThan(1e-6);
    }
    wheels[0]!.grounded = false;
    car.positionWheels(wheels);
    expect(car.tyreShadows.geometry.drawRange.count).toBe(18);
    expect(
      car.wheelPivots[0]!.position.clone()
        .sub(car.root.position)
        .applyQuaternion(inverse)
        .distanceTo(car.wheelOffsets[0]!),
    ).toBeLessThan(1e-6);
    for (const wheel of wheels) wheel.grounded = false;
    car.positionWheels(wheels);
    expect(car.tyreShadows.visible).toBe(false);
  } finally {
    for (const resource of resources) resource.dispose();
    vi.unstubAllGlobals();
  }
});
