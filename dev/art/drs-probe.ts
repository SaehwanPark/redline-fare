import * as THREE from 'three';
import type { RendererController } from '../../src/renderer/renderer-controller';

// Cover the exact road triangles, keeping depth-writing vehicles, kerbs,
// terrain and railings in place. Difference two opposite colours to count
// even the partially covered edge samples of distant chevrons.
export function drsProbe(get: () => RendererController) {
  return () => {
    const renderer = get();
    const { scene, batches } = renderer['built'];
    const camera = renderer['cameraRig'].camera;
    const backend = renderer['renderer'];
    const guide = renderer['marks']?.['mesh'] ?? renderer['cityOverlays']?.['chevronMesh'];
    if (!guide?.visible) throw Error('Guide missing');
    const surfaces: THREE.Mesh[] = [];
    if (batches) {
      const parts = batches.surfaces['parts'];
      // Road splits share the first material. Valley walls and slopes
      // occupy the remaining batches and must stay in the depth test.
      for (const { mesh } of parts)
        if (mesh.material === parts[0]!.mesh.material && mesh.visible) surfaces.push(mesh);
    } else
      scene.traverseVisible((o) => {
        if (o instanceof THREE.Mesh && o.geometry.getAttribute('deck')) surfaces.push(o);
      });
    if (!surfaces.length) throw Error('Road geometry missing');
    const canvas = document.createElement('canvas');
    const width = (canvas.width = backend.domElement.width),
      height = (canvas.height = backend.domElement.height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.globalCompositeOperation = 'copy';
    function mask(meshes: THREE.Mesh[]) {
      const saved = meshes.map((m) => m.material);
      function paint(color: number) {
        const mat = new THREE.MeshBasicMaterial({
          color,
          side: THREE.DoubleSide,
          fog: false,
          toneMapped: false,
          transparent: meshes[0] === guide,
          depthWrite: meshes[0] !== guide,
        });
        for (const m of meshes) m.material = mat;
        try {
          backend.render(scene, camera.clone());
          ctx.drawImage(backend.domElement, 0, 0);
          return ctx.getImageData(0, 0, width, height).data;
        } finally {
          for (const [i, m] of meshes.entries()) m.material = saved[i]!;
          mat.dispose();
        }
      }
      const a = paint(0xff00ff),
        b = paint(0x00ff00);
      let area = 0;
      // 80 by 45 cells of 16 CSS pixels. Integrate the overlap with the
      // cell edges because 1024 pixels do not divide evenly by 80.
      const cells = new Float64Array(80 * 45);
      for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
          const k = (y * width + x) * 4;
          const weight =
            Math.max(0, Math.min(a[k]! - b[k]!, b[k + 1]! - a[k + 1]!, a[k + 2]! - b[k + 2]!)) /
            255;
          if (!weight) continue;
          area += weight;
          const l = (x * 80) / width,
            t = (y * 45) / height,
            r = ((x + 1) * 80) / width,
            u = ((y + 1) * 45) / height;
          for (let i = Math.floor(l); i < r; i++)
            for (let j = Math.floor(t); j < u; j++) {
              const overlap =
                (Math.min(r, i + 1) - Math.max(l, i)) * (Math.min(u, j + 1) - Math.max(t, j));
              cells[j * 80 + i]! += overlap * weight;
            }
        }
      return { area, tiles: Array.from(cells, (n) => Math.round(65535 * n)) };
    }
    const road = mask(surfaces);
    const colors = guide instanceof THREE.InstancedMesh ? guide.instanceColor : null;
    if (guide instanceof THREE.InstancedMesh) guide.instanceColor = null;
    try {
      return { width, height, road, guide: mask([guide]) };
    } finally {
      if (guide instanceof THREE.InstancedMesh) guide.instanceColor = colors;
    }
  };
}
declare global {
  interface Window {
    artCoverage: ReturnType<typeof drsProbe>;
  }
}
