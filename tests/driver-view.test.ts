import { expect, it, vi } from 'vitest';
import { Group, Scene, PerspectiveCamera, Vector3, Quaternion, Euler } from 'three';
import { DriverView } from '../src/renderer/driver-view';
import type { BuiltWhiteboxScene } from '../src/renderer/scene-builder';
import { mountainPreset } from '../src/shared/mountain-cars';
import type { VehiclePreset } from '../src/shared/presets';

const { fail } = vi.hoisted(() => ({ fail: { once: false } }));
vi.mock('../src/renderer/cockpit', () => ({
  Cockpit: class {
    readonly group = new Group();
    constructor(preset: VehiclePreset) {
      if (fail.once) {
        fail.once = false;
        throw Error('no texture');
      }
      this.group.visible = false;
      this.group.name = preset.mountain?.id ?? preset.id;
    }
    dispose() {
      this.group.removeFromParent();
    }
  },
}));

function session() {
  const scene = new Scene();
  const vehicle = { root: new Group(), wheelPivots: Array.from({ length: 4 }, () => new Group()) };
  return {
    scene,
    vehicle,
    view: new DriverView({ scene, vehicle } as BuiltWhiteboxScene, mountainPreset('ff_compact')),
  };
}
it('discards late cabin work on a second switch or session exit', async () => {
  for (const stop of [false, true]) {
    const { view, scene, vehicle } = session();
    const loading = view.select('cockpit');
    if (stop) view.dispose();
    else await view.select('hood');
    await loading;
    expect(scene.children).toHaveLength(0);
    expect(view.display(true)).toBeUndefined();
    expect(vehicle.root.visible).toBe(true);
  }
});
it('restores the exterior for spectators and replaces the active model once per selection', async () => {
  const { view, scene, vehicle } = session();
  const loading = view.select('cockpit', 68);
  view.changeCar(mountainPreset('gc8'));
  await loading;
  const old = view.display(true)!;
  expect(old.group.name).toBe('gc8');
  expect(vehicle.root.visible).toBe(false);
  expect(vehicle.wheelPivots.every((p) => !p.visible)).toBe(true);
  expect(view.display(false)).toBeUndefined();
  expect(vehicle.wheelPivots.every((p) => p.visible)).toBe(true);
  expect(old.group.visible).toBe(false);
  expect(view.display(true)).toBe(old);
  view.changeCar(mountainPreset('ff_compact'));
  expect(view.display(true)?.group.name).toBe('ff_compact');
  expect(view.fov).toBe(68);
  expect(scene.children).toHaveLength(1);
  expect(old.group.parent).toBeNull();
  await view.select('chase');
  view.changeCar(mountainPreset('gc8'));
  expect(view.cabin).toBeUndefined();
  expect(scene.children).toHaveLength(0);
  expect(vehicle.root.visible).toBe(true);
});
it('keeps the car visible after a failed cabin and allows a new selection', async () => {
  const { view, vehicle } = session();
  fail.once = true;
  await expect(view.select('cockpit')).rejects.toThrow('no texture');
  expect(view.mode).toBe('chase');
  expect(view.display(true)).toBeUndefined();
  expect(vehicle.root.visible).toBe(true);
  await view.select('cockpit');
  expect(view.display(true)?.group.visible).toBe(true);
  view.dispose();
});

it('looks past the tail in chassis coordinates during a glance without changing the selected view', async () => {
  const { view } = session();
  await view.select('cockpit', 73);
  const camera = new PerspectiveCamera();
  const q = new Quaternion().setFromEuler(new Euler(0.17, 1.89, -0.16)),
    inv = q.clone().invert();
  const body = new Vector3(14, 4, -12);
  view.lookBack(camera, body, q);
  const aim = camera.getWorldDirection(new Vector3()).applyQuaternion(inv);
  expect(aim.x).toBeCloseTo(0);
  expect(aim.z).toBeGreaterThan(0.99);
  expect(aim.y).toBeLessThan(0);
  expect(camera.position.sub(body).applyQuaternion(inv).z).toBeGreaterThan(
    mountainPreset('ff_compact').halfLengthM,
  );
  expect(view.mode).toBe('cockpit');
  expect(view.fov).toBe(73);
  view.dispose();
});
