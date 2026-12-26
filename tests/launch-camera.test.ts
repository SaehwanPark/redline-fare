import { it, expect } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { LaunchCamera } from '../src/renderer/launch-camera';
import { ChaseClearance } from '../src/renderer/chase-clearance';
import { NearChase } from '../src/renderer/near-chase';
import { mountainPreset } from '../src/shared/mountain-cars';
import { WHITEBOX_TEST_TRACK } from '../src/data/whitebox-track';
import type { RawInputFrame } from '../src/shared/types';

const idle: RawInputFrame = {
  throttle: 0,
  brake: 0,
  steer: 0,
  handbrake: 0,
  gearShiftRequest: 0,
  mouseSteerNorm: 0,
  freelookYaw: 0,
  freelookPitch: 0,
  isDigitalSteer: true,
};

it('skips immediately on every driving command without consuming it or leaking the launch lens', () => {
  const intro = new LaunchCamera(),
    car = new Vector3(),
    camera = new PerspectiveCamera(57, 1.8);
  for (const key of Object.keys(idle).filter((k) => k !== 'isDigitalSteer')) {
    const raw = { ...idle, [key]: 1 };
    camera.position.set(0, 1.7, 7);
    camera.lookAt(car);
    intro.begin(2.25);
    intro.onInput(idle);
    intro.show(camera, car, 1 / 60);
    expect(camera.fov).toBe(42);
    expect((Math.atan2(camera.position.x, camera.position.z) * 180) / Math.PI).toBeCloseTo(35);
    intro.onInput(Object.freeze(raw));
    expect(intro.active).toBe(false);
    intro.restore(camera);
    expect(camera.fov).toBe(57);
    expect(raw).toEqual({ ...idle, [key]: 1 });
  }
});
it('abandons an obstructed orbit without disturbing the ordinary chase arm', () => {
  const clearance = new ChaseClearance({ ...WHITEBOX_TEST_TRACK, walls: [] });
  clearance.add(3, 4.4, 0.8, 1.1, 14, 0);
  const camera = new PerspectiveCamera(62, 1.8);
  const eye = new Vector3(0, 2.6, 7),
    car = new Vector3();
  const intro = new LaunchCamera();
  camera.position.copy(eye);
  camera.lookAt(car);
  intro.begin(2.25);
  intro.show(camera, car, 1 / 60, clearance);
  expect(intro.active).toBe(false);
  expect(camera.position).toEqual(eye);
  expect(camera.fov).toBe(62);
  clearance.resolve(car, camera.position, car, 1 / 60);
  expect(camera.position).toEqual(eye);
});
it('returns to the live chase within 0.83 seconds plus one display frame', () => {
  for (const fps of [20, 60, 120]) {
    const base = new PerspectiveCamera(56, 1.8),
      car = new Vector3(50, 2, 18);
    base.position.set(44, 4.65, 21);
    base.lookAt(58, 2.82, 14);
    const intro = new LaunchCamera(),
      camera = base.clone();
    intro.begin(2.2);
    let n = 0;
    while (intro.active && n < fps * 2) {
      intro.restore(camera);
      camera.position.copy(base.position);
      camera.quaternion.copy(base.quaternion);
      intro.show(camera, car, 1 / fps);
      n++;
    }
    expect(n / fps).toBeGreaterThanOrEqual(0.83);
    expect(n / fps).toBeLessThanOrEqual(0.83 + 1 / fps);
    intro.restore(camera);
    expect(camera.fov).toBe(56);
    expect(camera.position.distanceTo(base.position)).toBeLessThan(0.09);
    expect(camera.quaternion.angleTo(base.quaternion)).toBeLessThan(0.02);
  }
});
it('uses elapsed time on a crest and clears retained height on recovery', () => {
  const heights: number[] = [];
  for (const fps of [20, 30, 60, 120]) {
    const lens = new NearChase(mountainPreset('r32'));
    for (let i = 0; i < fps; i++) lens.update(0.6, 1.8, 0.05, false, 1 / fps);
    expect(lens.height).toBeCloseTo(3.36);
    for (let i = 0; i < fps; i++) lens.update(0.6, 1.8, 0, false, 1 / fps);
    heights.push(lens.height);
    lens.reset();
    lens.update(0.6, 1.8, 0, false, 1 / fps);
    expect(lens.height).toBeCloseTo(1.77);
  }
  expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(1e-9);
});
