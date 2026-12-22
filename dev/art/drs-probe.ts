import { WebGPURenderer } from 'three/webgpu';
import * as THREE from 'three';
import type { RendererController } from '../../src/renderer/renderer-controller';

// Cover the exact road triangles, keeping depth-writing vehicles, kerbs,
// terrain and railings in place. Difference two opposite colours to count
// even the partially covered edge samples of distant chevrons.
export function drsProbe(get: () => RendererController) {
  const draw = WebGPURenderer.prototype.render;
  const active: { gpu?: WebGPURenderer } = {};
  WebGPURenderer.prototype.render = function (...args) {
    active.gpu = this;
    return draw.apply(this, args);
  };
  return async () => {
    const renderer = get();
    const { scene, batches } = renderer['built'];
    const camera = renderer['cameraRig'].camera;
    const backend = renderer['renderer'];
    const { gpu } = active;
    if (!gpu || gpu.domElement !== backend.domElement) throw Error('Wrong DRS renderer');
    const raw = gpu;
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
        if (
          o instanceof THREE.Mesh &&
          (o.geometry.getAttribute('deck') || o.geometry.getAttribute('steel'))
        )
          surfaces.push(o);
        // New Philadelphia setts are coplanar with the street. Older
        // layouts used unnamed pads 12 mm above ground.
        if (
          o.parent === scene &&
          o instanceof THREE.InstancedMesh &&
          o.geometry instanceof THREE.PlaneGeometry &&
          o.count > 0 &&
          (o.name === 'street setts' || Math.abs(o.instanceMatrix.array[13]! - 0.012) < 1e-6)
        )
          surfaces.push(o);
      });
    if (!surfaces.length) throw Error('Road geometry missing');
    // A plain replacement material would depth-test the deck against
    // coplanar ground and measure the z-buffer precision instead of the road.
    const street = surfaces
      .filter((m) => m.name.startsWith('street '))
      .map((m) => {
        if (
          Array.isArray(m.material) ||
          m.material.depthFunc !== THREE.AlwaysDepth ||
          !m.material.depthTest ||
          !m.material.depthWrite
        )
          throw Error('Unexpected street material ' + m.name);
        return { name: m.name, order: m.renderOrder, depth: m.material.depthFunc };
      })
      .sort((a, b) => a.order - b.order);
    if (street.length && street.length !== surfaces.length) throw Error('Mixed street depth');
    const { width, height } = backend.domElement;
    // The screen output passes through ACES and sRGB. Read linear
    // coverage from an equal-size four-sample buffer before grading.
    const target = new THREE.RenderTarget(width, height, { samples: 4 });
    async function mask(meshes: THREE.Mesh[]) {
      const saved = meshes.map((m) => m.material);
      async function paint(color: number) {
        const mat = new THREE.MeshBasicMaterial({
          color,
          side: THREE.DoubleSide,
          fog: false,
          toneMapped: false,
          transparent: meshes[0] === guide,
          depthWrite: meshes[0] !== guide,
          depthFunc: meshes === surfaces && street.length ? street[0]!.depth : THREE.LessEqualDepth,
        });
        for (const m of meshes) m.material = mat;
        try {
          raw.setRenderTarget(target);
          raw.render(scene, camera.clone());
          const out = await raw.readRenderTargetPixelsAsync(target, 0, 0, width, height);
          return new Uint8Array(out.buffer, out.byteOffset, out.byteLength);
        } finally {
          raw.setRenderTarget(null);
          for (const [i, m] of meshes.entries()) m.material = saved[i]!;
          mat.dispose();
        }
      }
      const a = await paint(0xff00ff),
        b = await paint(0x00ff00);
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

    // Three waits for the WebGL fence via RAF. Keep the game callbacks
    // in the replay queue and service only the new readback requests.
    const frame = window.requestAnimationFrame;
    if (window.nativeFrame) window.requestAnimationFrame = window.nativeFrame;
    const colors = guide instanceof THREE.InstancedMesh ? guide.instanceColor : null;
    try {
      const road = await mask(surfaces);
      if (guide instanceof THREE.InstancedMesh) guide.instanceColor = null;
      return {
        width,
        height,
        road,
        guide: await mask([guide]),
        ...(street.length ? { street } : {}),
      };
    } finally {
      window.requestAnimationFrame = frame;
      target.dispose();
      if (guide instanceof THREE.InstancedMesh) guide.instanceColor = colors;
    }
  };
}
declare global {
  interface Window {
    artCoverage: ReturnType<typeof drsProbe>;
  }
}
