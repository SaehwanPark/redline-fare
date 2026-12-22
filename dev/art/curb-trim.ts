import type {} from './zip-curbs';

type Draw = { calls: number; triangles: number; data: ImageData['data'] };

// Isolate the shop trim on the same packaged approach, without changing
// the camera or advancing the car between the three draws at each pose.
export async function measureCurbTrim({ version, bounds }: { version: string; bounds: boolean }) {
  const current = version === '1.39.0';
  if (!current && version !== '1.38.0') throw Error('Unexpected shop control version');
  const game = window.zipRenderer!;
  const renderer = game['renderer'];
  const mesh = game['cityOverlays']!['nearby'][1]!.mesh;
  const { city } = window.curbTest;
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.globalCompositeOperation = 'copy';
  const probe = {
    // Project every box corner independently of the renderer's sphere test.
    // A negative maximum for any side excludes the whole batch.
    clip() {
      const eye = game['cameraRig'].camera;
      const clip = eye.projectionMatrix
        .clone()
        .multiply(eye.matrixWorldInverse)
        .multiply(mesh.matrixWorld);
      const local = mesh.matrix.clone(),
        matrix = local.clone();
      const sides = [-Infinity, -Infinity, -Infinity, -Infinity, -Infinity];
      const vertices = mesh.geometry.getAttribute('position');
      if (vertices.count !== 24 || mesh.castShadow) throw Error('Unexpected trim geometry');
      const box = new Set<string>();
      for (let i = 0; i < vertices.count; i++) {
        const vertex = [vertices.getX(i), vertices.getY(i), vertices.getZ(i)];
        if (vertex.some((v) => Math.abs(v) !== 0.5)) throw Error('Non-unit shop box');
        box.add(vertex.join(','));
      }
      if (box.size !== 8) throw Error('Missing box corner');
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, local);
        const e = matrix.multiplyMatrices(clip, local).elements;
        for (let j = 0; j < 8; j++) {
          const x = j & 1 ? 0.5 : -0.5,
            y = j & 2 ? 0.5 : -0.5,
            z = j & 4 ? 0.5 : -0.5;
          const u = e[0] * x + e[4] * y + e[8] * z + e[12];
          const v = e[1] * x + e[5] * y + e[9] * z + e[13];
          const w = e[3] * x + e[7] * y + e[11] * z + e[15];
          sides[0] = Math.max(sides[0]!, w + u);
          sides[1] = Math.max(sides[1]!, w - u);
          sides[2] = Math.max(sides[2]!, w + v);
          sides[3] = Math.max(sides[3]!, w - v);
          sides[4] = Math.max(sides[4]!, w);
        }
      }
      return sides;
    },
    paint() {
      const calls = renderer.getDrawCalls();
      const triangles = renderer.getTriangles();
      renderer.render(game['built'].scene, game['cameraRig'].camera.clone());
      ctx.drawImage(renderer.domElement, 0, 0);
      return {
        calls: renderer.getDrawCalls() - calls,
        triangles: renderer.getTriangles() - triangles,
        data: ctx.getImageData(0, 0, canvas.width, canvas.height).data,
      };
    },
    async record(draw: Draw) {
      const bytes = await crypto.subtle.digest('SHA-256', draw.data);
      const hash = Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join(
        '',
      );
      return { calls: draw.calls, triangles: draw.triangles, hash };
    },
  };
  const frames = [];
  for (let i = 0; i < 600; i++) {
    if (i) window.replayKeys([i <= 96 ? 'W' : '']);
    const {
      tick,
      position: { x, z },
    } = city.getVehicleSnapshot();
    if (!mesh.visible || mesh.frustumCulled !== current || mesh.geometry.drawRange.count !== 30)
      throw Error('Unexpected shop trim state');
    if (renderer.domElement.width !== canvas.width || renderer.domElement.height !== canvas.height)
      throw Error('Unexpected drawing buffer dimensions');
    const normal = probe.paint();
    let changed;
    try {
      if (current) mesh.frustumCulled = false;
      else mesh.visible = false;
      changed = probe.paint();
    } finally {
      mesh.frustumCulled = current;
      mesh.visible = true;
    }
    const restore = probe.paint();
    const draws = await Promise.all([normal, changed, restore].map(probe.record));
    if (tick !== city.getVehicleSnapshot().tick) throw Error('Car moved during trim control');
    frames.push({ tick, x, z, count: mesh.count, draws, clip: bounds ? probe.clip() : undefined });
    if (city.dispatch.getPhase() === 'to_dropoff') break;
  }
  return frames;
}
