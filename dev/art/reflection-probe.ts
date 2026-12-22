import { Mesh } from 'three';
import { refreshDistance } from '../../src/renderer/body-reflection';
import { MeshPhysicalNodeMaterial } from 'three/webgpu';
import type { RendererController } from '../../src/renderer/renderer-controller';
import type { VehicleSnapshot } from '../../src/shared/types';

// Called only after the unmodified still has been saved. All passes use
// exactly the same pose. Classify materials with two emissive colours:
// toggling mesh visibility would expose pixels behind the car and change
// its shadow, so it cannot separate glass from paint at an MSAA edge.
export function reflectionProbe(
  get: () => RendererController,
  tick: () => Readonly<VehicleSnapshot>,
) {
  return () => {
    const active = get();
    const { scene, vehicle } = active['built'];
    const rd = active['renderer'];
    const cam = active['cameraRig'].camera;
    const probe = active['cityOverlays']?.reflections,
      sky = active['sky'];
    const body = vehicle.bodyMat;
    const materials = new Set<MeshPhysicalNodeMaterial>();
    vehicle.root.traverseVisible((o) => {
      if (o instanceof Mesh && o.material instanceof MeshPhysicalNodeMaterial)
        materials.add(o.material);
    });
    const glass = Array.from(materials).find((m) => m !== body);
    if (
      !sky ||
      !probe ||
      !(body instanceof MeshPhysicalNodeMaterial) ||
      materials.size !== 2 ||
      !glass
    )
      throw Error('Expected two player finishes and a local sky');

    const canvas = document.createElement('canvas');
    const w = (canvas.width = rd.domElement.width),
      h = (canvas.height = rd.domElement.height);
    const c = canvas.getContext('2d', { willReadFrequently: true })!;
    c.globalCompositeOperation = 'copy';
    const take = () => {
      rd.render(scene, cam.clone());
      c.drawImage(rd.domElement, 0, 0);
      return c.getImageData(0, 0, w, h).data;
    };
    const ref = take();
    const sample = (m: MeshPhysicalNodeMaterial) => {
      const old = m.emissive.clone();
      try {
        m.emissive.setRGB(4, 0, 0);
        const red = take();
        m.emissive.setRGB(0, 4, 0);
        const green = take();
        const mask = [];
        for (let j = 0; j < red.length; j += 4) {
          const delta = Math.max(red[j]! - green[j]!, green[j + 1]! - red[j + 1]!);
          if (delta > 1) mask.push(j / 4);
        }
        if (mask.length < 50) throw Error('Material absent');
        return mask;
      } finally {
        m.emissive.copy(old);
      }
    };
    const paint = sample(body),
      windows = sample(glass);
    const both = Array.from(new Set([...paint, ...windows]));
    const first = take();
    const lights = probe['lamps'],
      walls = probe['colors'];
    const uniform = [
      sky['cloud'].value,
      sky['horizon'].value,
      sky['zenith'].value,
      sky['light'].value,
    ];
    const diffuse = uniform.map((v) => v.clone());
    const light = lights.map((v) => v.w),
      height = walls.map((v) => v.w);
    const pos = active['interpPos'],
      x = pos.x,
      z = pos.z;
    const refresh = (dx: number, dz: number) => {
      // Test all candidates for the previous cache origin. Do not move
      // the vehicle or camera. Invalidate via the normal update method.
      probe['revision'] = -1;
      probe.update(x + dx, z + dz, active['glow'], tick().poles);
    };
    const compare = (test: Uint8ClampedArray) => {
      let peak = 0,
        changed = 0,
        different = 0,
        affected = 0;
      for (const p of both) {
        const k = p * 4,
          dr = test[k]! - ref[k]!,
          dg = test[k + 1]! - ref[k + 1]!,
          db = test[k + 2]! - ref[k + 2]!;
        if (!dr && !dg && !db) continue;
        different++;
        const y = Math.abs(54 * dr + 183 * dg + 19 * db) / 256;
        peak = Math.max(peak, y);
        if (y >= 8) changed++;
        if (Math.max(Math.abs(dr), Math.abs(dg), Math.abs(db)) >= 8) affected++;
      }
      return { peak, different, changed, affected };
    };
    const patch = (frame: Uint8ClampedArray, p: number) => [
      frame[4 * p]!,
      frame[4 * p + 1]!,
      frame[4 * p + 2]!,
    ];
    const wallInfo = probe['boxes'].flatMap((b, i) =>
      height[i]! > 0 ? [[...b.toArray(), height[i]!, ...probe['panes'][i]!.toArray()]] : [],
    );
    try {
      for (const l of lights) l.w = 0;
      const lampsOff = take();
      lights.forEach((l, i) => (l.w = light[i]!));
      for (const a of walls) a.w = -1;
      const wallsOff = take();
      walls.forEach((a, i) => (a.w = height[i]!));
      for (const v of uniform) v.setRGB(0, 0, 0);
      const skyOff = take();
      uniform.forEach((v, i) => v.copy(diffuse[i]!));
      const record = (mask: number[]) =>
        mask.map((p) => [
          p,
          ...patch(ref, p),
          ...patch(lampsOff, p),
          ...patch(wallsOff, p),
          ...patch(skyOff, p),
        ]);
      const alternate = [];
      for (let j = 0; j < 8; j++) {
        const angle = (j * Math.PI) / 4;
        const radius = refreshDistance - 0.001;
        refresh(Math.cos(angle) * radius, Math.sin(angle) * radius);
        alternate.push(compare(take()));
      }
      refresh(0, 0);
      return {
        backend: rd.backendName,
        w,
        h,
        x,
        z,
        wallInfo,
        lamps: light.filter((n) => n > 0).length,
        paint: record(paint),
        glass: record(windows),
        first: compare(first),
        alternate,
        restored: compare(take()),
      };
    } finally {
      uniform.forEach((v, i) => v.copy(diffuse[i]!));
      refresh(0, 0);
      rd.render(scene, cam);
    }
  };
}

declare global {
  interface Window {
    artReflections: ReturnType<typeof reflectionProbe>;
  }
}
