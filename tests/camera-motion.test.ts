import { expect, it, vi } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { HeadlessSimulation } from '../src/core/simulation';
import { WHITEBOX_TEST_TRACK } from '../src/data/whitebox-track';
import { ChaseClearance } from '../src/renderer/chase-clearance';
import { ChaseCameraRig } from '../src/renderer/camera-rig';
import { VEHICLE_PRESET_ORDER } from '../src/shared/presets';

it('stays outside an oblique wall on reset and eases back without changing the follow spring', () => {
  const guard = new ChaseClearance({ ...WHITEBOX_TEST_TRACK, walls: [] });
  const car = new Vector3(0, 0.9, 0);
  const eye = new Vector3();
  const aim = new Vector3(-4, 1.2, -4);
  const original = aim.clone();
  const yaw = 0.93;
  const away = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  guard.add(4 * away.x, 4 * away.z, 3, 0.9, 4, yaw);
  function update() {
    eye.copy(car).addScaledVector(away, 8);
    eye.y = 3.4;
    guard.resolve(car, eye, aim, 1 / 60);
    return eye.clone().sub(car).dot(away);
  }
  expect(update()).toBeCloseTo(2.7, 5);
  car.set(20, 0.9, -40);
  const returning = update();
  expect(returning).toBeGreaterThan(2.7);
  expect(returning).toBeLessThan(3.3);
  for (let i = 0; i < 130; i++) update();
  expect(update()).toBeCloseTo(8, 5);
  expect(aim).toEqual(original);
  guard.reset();
  expect(update()).toBeCloseTo(8, 5);
});

it('keeps a consistent arm at speed, follows a reversing car and suppresses induced motion live', async () => {
  const sim = await HeadlessSimulation.create({ layout: WHITEBOX_TEST_TRACK });
  const preference = { matches: false };
  vi.stubGlobal('matchMedia', () => preference);
  try {
    const p = new Vector3(0, 0.9, 0),
      q = new Quaternion();
    const v = { ...sim.getSnapshot(), position: p, rotation: q, groundedWheels: 4 };
    for (const hz of [20, 30, 60, 120]) {
      const rig = new ChaseCameraRig(16 / 9);
      const drive = (kmh: number) => {
        const speed = kmh / 3.6;
        v.speedKmh = Math.abs(kmh);
        v.speedMs = Math.abs(speed);
        v.forwardSpeedMs = speed;
        v.linearVelocity = { x: 0, y: 0, z: -speed };
        for (let i = 0; i < 2 * hz; i++) {
          p.z -= speed / hz;
          rig.update(v, p, q, 1 / hz);
        }
        return rig.camera.position.z - p.z;
      };
      expect(drive(120)).toBeGreaterThan(8.6);
      expect(drive(120)).toBeLessThan(9.1);
      expect(drive(-40)).toBeGreaterThan(7);
      expect(drive(0)).toBeCloseTo(7.3, 3);
      preference.matches = true;
      drive(138);
      expect(Math.abs(rig.camera.fov - 64)).toBeLessThanOrEqual(0.05);
      const calm = rig.camera.position.y;
      v.poles = { fallen: [], revision: 1, hitAt: 0, impulse: 28000 };
      v.simTimeSec = 0.03;
      rig.update(v, p, q, 1 / hz);
      expect(rig.camera.position.y).toBeCloseTo(calm, 5);
      preference.matches = false;
      rig.update(v, p, q, 1 / hz);
      expect(rig.camera.position.y - calm).toBeGreaterThan(0.06);
      // Compare recovery over the same 100 ms at every display rate.
      for (let i = 1; i < hz / 10; i++) rig.update(v, p, q, 1 / hz);
      expect(rig.camera.fov).toBeGreaterThan(65.35);
      expect(rig.camera.fov).toBeLessThan(65.65);
    }
  } finally {
    vi.unstubAllGlobals();
    sim.dispose();
  }
});

it('isolates a one-tick jolt on the hood and clears its roll when switching or resetting', async () => {
  const sim = await HeadlessSimulation.create({ layout: WHITEBOX_TEST_TRACK });
  try {
    const position = new Vector3(0, 1, 0),
      rotation = new Quaternion();
    const rig = new ChaseCameraRig(16 / 9, true);
    const v = { ...sim.getSnapshot(), position, rotation };
    for (const presetId of VEHICLE_PRESET_ORDER) {
      v.presetId = presetId;
      rig.resetToSnapshot(v);
      rig.update(v, position, rotation, 1 / 60, 0, true);
      const straight = rig.camera.quaternion.clone();
      const bump = rotation.clone().setFromAxisAngle(new Vector3(1, 0, 0), 0.18);
      rig.update(v, position, bump, 1 / 60, 0, true);
      const delta = straight.angleTo(rig.camera.quaternion);
      expect(delta).toBeGreaterThan(0.01);
      expect(delta).toBeLessThan(0.06);
      const tilt = rotation.clone().setFromAxisAngle(new Vector3(0, 0, 1), 0.4);
      for (let i = 0; i < 60; i++) rig.update(v, position, tilt, 1 / 60, 0, true);
      expect(Math.abs(rig.camera.up.x)).toBeGreaterThan(0.25);
      rig.resetToSnapshot(v);
      expect(rig.camera.up.toArray()).toEqual([0, 1, 0]);
      rig.update(v, position, rotation, 1 / 60, 0, true);
      expect(straight.angleTo(rig.camera.quaternion)).toBeLessThan(1e-6);
    }
  } finally {
    sim.dispose();
  }
});
