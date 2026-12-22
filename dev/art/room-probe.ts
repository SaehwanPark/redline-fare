import type { Mesh } from 'three';
import type {} from './tyre-view';

// Independent controls on the same C4 pose. Keep the visible facade and
// the copy of each room in the car separate until the final comparison.
export function inspectRooms() {
  const ctrl = window.zipRenderer!,
    city = window.stanceCity!;
  const rd = ctrl['renderer'],
    scene = ctrl['built'].scene,
    camera = ctrl['cameraRig'].camera;
  const found: Mesh[] = [];
  scene.traverseVisible((item) => {
    const mesh = item as Mesh;
    if (mesh.isMesh && mesh.geometry.hasAttribute('styleData')) found.push(mesh);
  });
  if (found.length !== 1) throw Error('Missing facade');
  const attr = found[0]!.geometry.getAttribute('styleData');
  const panes = ctrl['cityOverlays']!.reflections!['panes'];
  const ids = panes.map((p) => p.w);
  const original = Float32Array.from({ length: attr.count }, (_, i) => attr.getZ(i));
  const buildings = city.roadGraph.buildings;
  if (attr.count !== 16 * buildings.length) throw Error('Missing wall');
  const walls: number[][] = [];
  for (const [i, b] of buildings.entries()) {
    const w = Math.fround(b.halfWidthX),
      l = Math.fround(b.halfLengthZ);
    for (let f = 0; f < 4; f++) {
      const d = f % 2 ? w + l : Math.abs(w - l);
      const raw = Math.fround(391 * i + Math.fround(d));
      const first = i * 16 + f * 4;
      const key = original[first]!;
      for (let j = 1; j < 4; j++)
        if (key !== original[first + j]) throw Error('Wall corner mismatch');
      walls.push([raw, key]);
    }
  }
  const v = city.getVehicleSnapshot();
  const state = {
    tick: v.tick,
    pos: { ...v.position },
    speed: v.speedKmh,
    view: camera.matrixWorld.toArray(),
    backend: rd.backendName,
    scale: ctrl['drs'].getScale(),
    calls: rd.getDrawCalls(),
    walls,
  };
  const canvas = document.createElement('canvas');
  canvas.width = rd.domElement.width;
  canvas.height = rd.domElement.height;
  if (canvas.width !== 1280 || canvas.height !== 720) throw Error('Unexpected viewport');
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const origin = camera.position.x;
  const probe = {
    draw() {
      camera.position.x = origin;
      rd.render(scene, camera);
      ctx.drawImage(rd.domElement, 0, 0);
      return canvas.toDataURL().split(',')[1]!;
    },
    // An offset of 1/32 is smaller than the distance of every non-tie
    // to the boundary but larger than float32 spacing for every slot.
    control(tie: null | 0 | 1, offset: number) {
      for (const [i, [raw, key]] of walls.entries()) {
        const value =
          tie === null ? key! : raw! % 1 === 0.5 ? Math.floor(raw!) + tie : Math.round(raw!);
        for (let j = 0; j < 4; j++) attr.setZ(i * 4 + j, value);
      }
      attr.needsUpdate = true;
      panes.forEach((p, i) => {
        p.w = ids[i]! + offset;
      });
    },
    read() {
      return ctx.getImageData(0, 0, 1280, 720).data;
    },
  };
  try {
    const full = probe.draw();
    const ref = probe.read();
    const delta = [];
    for (const x of [-0.0001, -0.00001, 0.00001, 0.0001]) {
      camera.position.x = origin + x;
      rd.render(scene, camera);
      ctx.drawImage(rd.domElement, 0, 0);
      const now = probe.read();
      let n = 0;
      for (let j = 0; j < now.length; j += 4)
        if (
          Math.abs(now[j]! - ref[j]!) >= 64 ||
          Math.abs(now[j + 1]! - ref[j + 1]!) >= 64 ||
          Math.abs(now[j + 2]! - ref[j + 2]!) >= 64
        )
          n++;
      delta.push(n);
    }
    probe.control(0, -1 / 32);
    const lower = probe.draw();
    probe.control(1, 0);
    const wallsOnly = probe.draw();
    probe.control(1, 1 / 32);
    const upper = probe.draw();
    probe.control(null, 0);
    const again = probe.draw();
    if (city.getVehicleSnapshot().tick !== state.tick) throw Error('Unexpected advance');
    return { ...state, delta, png: { full, lower, wallsOnly, upper, again } };
  } finally {
    camera.position.x = origin;
    probe.control(null, 0);
  }
}
