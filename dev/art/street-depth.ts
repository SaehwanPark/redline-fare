import * as THREE from 'three';
import { WebGPURenderer } from 'three/webgpu';
import type { RendererController } from '../../src/renderer/renderer-controller';
import { PHILLY_WORLD_LAYOUT as layout } from '../../src/data/philly-city';

// The reference paints each surface in physical order from the bottom up
// without testing depth. Reverse the insertion order for the actual draw
// priorities. A normal solid just below the street must be occluded and the
// same solid just above it must remain fully visible.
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
  const parts: { rank: number; mesh: THREE.Mesh; priority: number; source: THREE.Material }[] = [];
  const solid = new THREE.Mesh(
    new THREE.PlaneGeometry(36, 36).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xff0000 }),
  );
  scene.add(solid);
  ctrl['built'].scene.traverseVisible((o) => {
    if (!(o instanceof THREE.Mesh) || Array.isArray(o.material)) return;
    const src = o.material as THREE.Material;
    const rank = names.findIndex((n) => o.name === 'street ' + n);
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
      priority: o.renderOrder,
      source: src,
    });
    scene.add(mesh);
  });
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  function render(order: number) {
    if (order === -1) scene.children.reverse();
    solid.visible = order === 1 || order >= 2;
    solid.position.set(cam.position.x, order === 1 ? -0.1 : 0.1, cam.position.z);
    for (const { mesh, rank, priority, source } of parts) {
      mesh.visible = order !== 3;
      mesh.renderOrder = order === 0 ? rank : priority;
      const mat = mesh.material as THREE.Material;
      mat.depthWrite = order !== 0 && source.depthWrite;
      mat.depthTest = order !== 0 && source.depthTest;
      mat.depthFunc = source.depthFunc;
      mat.needsUpdate = true;
    }
    gpu.render(scene, cam);
    if (order === -1) scene.children.reverse();
    ctx.drawImage(gpu.domElement, 0, 0);
    return ctx.getImageData(0, 0, w, h).data;
  }
  function test(key: string) {
    const plan = render(0),
      near = render(1),
      far = render(-1),
      above = render(2),
      alone = render(3);
    const counts = Array.from({ length: names.length + 1 }, () => 0);
    let wrong = 0,
      foreground = 0,
      covered = 0;
    const examples = [];
    for (let i = 0; i < plan.length; i += 4) {
      const id = Math.round(plan[i]! / 32);
      counts[id]!++;
      if (alone[i] === 255) foreground++;
      if (above[i] === 255) covered++;
      if (plan[i] !== near[i] || plan[i] !== far[i] || (alone[i] === 255) !== (above[i] === 255)) {
        wrong++;
        if (examples.length < 8) examples.push([i / 4, plan[i], near[i], far[i]]);
      }
    }
    return {
      key,
      counts,
      foreground,
      covered,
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
      order: parts.map(({ rank, priority, source }) => [
        rank,
        priority,
        source.depthWrite,
        source.depthTest,
        source.depthFunc === THREE.AlwaysDepth,
      ]),
      rows,
    };
  } finally {
    solid.geometry.dispose();
    solid.material.dispose();
    for (const p of parts) (p.mesh.material as THREE.Material).dispose();
    gpu.dispose();
  }
}
