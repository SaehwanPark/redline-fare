import * as THREE from 'three';
import { WebGPURenderer } from 'three/webgpu';
import type { RendererController } from '../../src/renderer/renderer-controller';
import { PHILLY_WORLD_LAYOUT as layout } from '../../src/data/philly-city';

// The reference paints each surface in physical order from the bottom up
// without testing depth. Compare the actual material bias in both draw orders.
// Check every categorical pixel independently of its brightness or albedo.
const names = ['ground', 'asphalt', 'setts', 'rails', 'lane', 'markings', 'pothole'];

export async function checkStreetDepth(ctrl: RendererController, sweep: boolean) {
  const source = ctrl['renderer'],
    cam = ctrl['cameraRig'].camera.clone();
  const w = source.domElement.width,
    h = source.domElement.height;
  const gpu = new WebGPURenderer({
    antialias: false,
    forceWebGL: source.backendName.includes('WebGL2'),
  });
  gpu.setSize(w, h);
  await gpu.init();
  const scene = new THREE.Scene();
  const parts: { rank: number; mesh: THREE.Mesh; bias: number; factor: number }[] = [];
  ctrl['built'].scene.traverseVisible((o) => {
    if (!(o instanceof THREE.Mesh) || Array.isArray(o.material)) return;
    const src = o.material as THREE.Material;
    const rank = names.findIndex((n) => src.name === 'street ' + n);
    if (rank < 0) return;
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color((rank + 1) * 0x200000),
      side: src.side,
    });
    let mesh: THREE.Mesh;
    if (o instanceof THREE.InstancedMesh) {
      const inst = new THREE.InstancedMesh(o.geometry, mat, o.count);
      inst.instanceMatrix = o.instanceMatrix;
      mesh = inst;
    } else mesh = new THREE.Mesh(o.geometry, mat);
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(o.matrixWorld);
    mesh.frustumCulled = o.frustumCulled;
    parts.push({
      rank,
      mesh,
      bias: src.polygonOffset ? src.polygonOffsetUnits : 0,
      factor: src.polygonOffset ? src.polygonOffsetFactor : 0,
    });
    scene.add(mesh);
  });
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  function render(order: number) {
    for (const { mesh, rank, bias, factor } of parts) {
      mesh.renderOrder = (order || 1) * (rank + 1);
      const mat = mesh.material as THREE.Material;
      mat.depthWrite = mat.depthTest = order !== 0;
      mat.polygonOffset = order !== 0 && (bias > 0 || factor > 0);
      mat.polygonOffsetUnits = bias;
      mat.polygonOffsetFactor = factor;
      mat.needsUpdate = true;
    }
    gpu.render(scene, cam);
    ctx.drawImage(gpu.domElement, 0, 0);
    return ctx.getImageData(0, 0, w, h).data;
  }
  function test(key: string) {
    const plan = render(0),
      near = render(1),
      far = render(-1);
    const counts = Array.from({ length: names.length + 1 }, () => 0);
    let wrong = 0;
    const examples = [];
    for (let i = 0; i < plan.length; i += 4) {
      const id = Math.round(plan[i]! / 32);
      counts[id]!++;
      if (plan[i] !== near[i] || plan[i] !== far[i]) {
        wrong++;
        if (examples.length < 8) examples.push([i / 4, plan[i], near[i], far[i]]);
      }
    }
    return {
      key,
      counts,
      wrong,
      examples,
      eye: cam.matrixWorld.toArray(),
      projection: cam.projectionMatrix.toArray(),
    };
  }
  try {
    if (new Set(parts.map((p) => p.rank)).size !== names.length)
      throw Error('Missing street surfaces ' + parts.map((p) => names[p.rank]));
    const rows = [test('driver')];
    if (sweep) {
      const rail = layout.surfacePads.find((s) => s.surface === 'trolley_rail')!;
      const setts = layout.surfacePads.find((s) => s.surface === 'cobblestone')!;
      const hole = layout.potholes![0]!;
      const sites = [
        { name: 'rail', x: rail.centerX, z: rail.centerZ },
        { name: 'setts', x: setts.centerX, z: setts.centerZ },
        { name: 'hole', x: hole.x, z: hole.z },
        { name: 'spawn', x: layout.spawnPos.x, z: layout.spawnPos.z },
      ];
      for (const { name, x, z } of sites)
        for (const [i, y] of [0.35, 1.3, 3.2, 12].entries())
          for (const [k, angle] of [0, 0.23, 1.57].entries()) {
            const d = 3 + y * 2;
            cam.position.set(x + d * Math.sin(angle), y, z + d * Math.cos(angle));
            cam.lookAt(x, 0, z);
            rows.push(test(name + '-' + i + '-' + k));
          }
    }
    return {
      w,
      h,
      backend: source.backendName,
      names,
      bias: parts.map(({ rank, bias, factor }) => [rank, bias, factor]),
      rows,
    };
  } finally {
    gpu.dispose();
  }
}
