import { expect, it, vi } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { HeadlessSimulation } from '../src/core/simulation';
import { WHITEBOX_TEST_TRACK } from '../src/data/whitebox-track';
import { ChaseCameraRig } from '../src/renderer/camera-rig';
import { mountainPreset } from '../src/shared/mountain-cars';

it('frames moving cars immediately on restart, including a grade, and reverts to the old spring', async () => {
  const sim = await HeadlessSimulation.create({ layout: WHITEBOX_TEST_TRACK });
  const media = { matches: false };
  vi.stubGlobal('matchMedia', () => media);
  try {
    const q = new Quaternion(),
      pos = new Vector3(0, 1, 0);
    const v = {
      ...sim.getSnapshot(),
      position: pos,
      rotation: q,
      speedKmh: 150,
      speedMs: 150 / 3.6,
      forwardSpeedMs: 150 / 3.6,
      linearVelocity: { x: 0, y: 0, z: -150 / 3.6 },
      groundedWheels: 0,
    };
    const rig = new ChaseCameraRig(1.83, true),
      legacy = new ChaseCameraRig(1.83, true);
    rig.setVehicle(mountainPreset('r32'));
    const step = (hz: number, grade: number) => {
      pos.z -= v.forwardSpeedMs / hz;
      pos.y += (v.forwardSpeedMs / hz) * grade;
      rig.update(v, pos, q, 1 / hz, grade);
    };
    step(60, 0);
    const arm = rig.camera.position.z - pos.z;
    expect(arm).toBeGreaterThan(6);
    expect(arm).toBeLessThan(6.9);
    for (const hz of [20, 60, 120]) {
      for (let i = 0; i < hz; i++) step(hz, 0.1);
      expect(rig.camera.position.z - pos.z).toBeCloseTo(arm, 7);
      expect(rig.camera.position.y - pos.y).toBeGreaterThan(2);
    }
    rig.setVehicle(mountainPreset('idr'));
    step(60, 0.1);
    expect(rig.camera.position.z - pos.z).toBeGreaterThan(arm + 0.6);
    media.matches = true;
    rig.resetToSnapshot(v, 0.1);
    expect(rig.camera.fov).toBe(64);
    media.matches = false;
    rig.setFarChase(true);
    for (let i = 0; i < 80; i++) {
      step(60, 0);
      legacy.update(v, pos, q, 1 / 60);
      expect(rig.camera.position.toArray()).toEqual(legacy.camera.position.toArray());
      expect(rig.camera.fov).toBe(legacy.camera.fov);
      expect(rig.camera.quaternion.toArray()).toEqual(legacy.camera.quaternion.toArray());
    }
    rig.setFarChase(false);
    rig.setAspect(1.5);
    step(60, 0);
    expect(rig.camera.position.z - pos.z).toBeGreaterThan(arm);
    expect(rig.camera.fov).toBe(67);
  } finally {
    vi.unstubAllGlobals();
    sim.dispose();
  }
});
