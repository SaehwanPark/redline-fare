import { expect, it } from 'vitest';
import { Vector3, Quaternion } from 'three';
import lab from '../dev/circuit/lab.json';
import { HeadlessSimulation } from '../src/core/simulation';
import { parseTrack, circuitLayout } from '../src/shared/circuit/track';
import { ChaseCameraRig } from '../src/renderer/camera-rig';
import { ghostFade } from '../src/renderer/circuit-ghost';

it('keeps a ghost visible ahead or alongside but clear of the chase sightline', () => {
  const car = new Vector3(),
    eye = new Vector3(0, 3, 8);
  expect(ghostFade(car, eye, new Vector3(0, 0, -6))).toBe(1);
  expect(ghostFade(car, eye, new Vector3(0, 0, 4))).toBe(0);
  expect(ghostFade(car, eye, new Vector3(0, 0, 8))).toBe(0);
  expect(ghostFade(car, eye, new Vector3(4, 0, 3))).toBe(1);
  expect(ghostFade(car, eye, new Vector3(0, 0, 0))).toBe(0);
  expect(ghostFade(car, eye, new Vector3(0, 0, -3))).toBeGreaterThan(0);
});

it('holds the chase distance at 200 km/h on a 10% grade through a hood switch', async () => {
  const sim = await HeadlessSimulation.create({ layout: circuitLayout(parseTrack(lab, 'lab'), 0) });
  try {
    for (const hz of [20, 30, 60, 120]) {
      const rig = new ChaseCameraRig(16 / 9, true);
      const speed = 200 / 3.6,
        position = new Vector3(),
        rotation = new Quaternion();
      const v = {
        ...sim.getSnapshot(),
        position,
        rotation,
        speedKmh: 200,
        speedMs: speed,
        forwardSpeedMs: speed,
        linearVelocity: { x: 0, y: 0.1 * speed, z: -speed },
      };
      for (let i = 0; i <= hz * 3; i++) {
        position.set(0, (i * speed * 0.1) / hz, (-i * speed) / hz);
        rig.update(v, position, rotation, 1 / hz, 0.1, i >= hz && i < 2 * hz);
        if (i === 2 * hz || i === 3 * hz) {
          const eye = rig.camera.position;
          expect(eye.z - position.z).toBeGreaterThan(8.8);
          expect(eye.z - position.z).toBeLessThan(9.5);
          expect(eye.y - position.y).toBeGreaterThan(1.7);
          expect(eye.y - position.y).toBeLessThan(2.2);
          expect(rig.camera.fov).toBeGreaterThan(67);
        }
      }
    }
  } finally {
    sim.dispose();
  }
});
