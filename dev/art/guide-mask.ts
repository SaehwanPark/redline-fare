import { Vector3 } from 'three';
import type { RendererController } from '../../src/renderer/renderer-controller';

// Leaf cutouts can differ between render passes, even far outside a guide.
// Retain the raw deltas and independently bound each arrow in canvas pixels.
// Include a full pixel beyond the bevel for edge coverage and MSAA.
export function guideRegions(active: RendererController) {
  const mesh = active['marks']?.['mesh'];
  if (!mesh?.visible) return [];
  const { width, height } = active['renderer'].domElement;
  const camera = active['cameraRig'].camera.clone();
  camera.updateMatrixWorld();
  const pos = mesh.geometry.getAttribute('position');
  const stride = pos.count / 18;
  if (stride !== 12 && stride !== 18 && stride !== 24 && stride !== 30)
    throw Error('Unexpected arrow geometry');
  const v = new Vector3();
  const regions: number[][] = [];
  for (let i = 0; i < pos.count; i += stride) {
    let left = Infinity,
      top = Infinity,
      right = -Infinity,
      bottom = -Infinity;
    for (let j = i; j < i + stride; j++) {
      v.fromBufferAttribute(pos, j)
        .applyMatrix4(mesh.matrixWorld)
        .applyMatrix4(camera.matrixWorldInverse);
      if (v.z >= -camera.near) {
        // Near-plane clipping can create an extremum between vertices.
        left = top = 0;
        right = width;
        bottom = height;
        break;
      }
      v.applyMatrix4(camera.projectionMatrix);
      const x = (1 + v.x) * width * 0.5,
        y = (1 - v.y) * height * 0.5;
      left = Math.min(left, Math.floor(x) - 1);
      top = Math.min(top, Math.floor(y) - 1);
      right = Math.max(right, Math.ceil(x) + 1);
      bottom = Math.max(bottom, Math.ceil(y) + 1);
    }
    regions.push([left, top, right, bottom]);
  }
  return regions;
}

// Capture the original four-triangle colour face independently of the
// rim, occlusion by the transparent ghost and changing asphalt below it.
export function guideCores(active: RendererController) {
  const mesh = active['marks']?.['mesh'];
  if (!mesh?.visible) return [];
  const p = mesh.geometry.getAttribute('position'),
    c = mesh.geometry.getAttribute('color');
  const step = p.count / 18;
  const rows: number[][] = [];
  for (let i = 0; i < 18; i++)
    for (let j = 0; j < 6; j++) {
      const k = i * step + j;
      rows.push([p.getX(k), p.getY(k), p.getZ(k), c.getX(k), c.getY(k), c.getZ(k)]);
    }
  return rows;
}

// Distinguish a distant arrow from the bright skyline behind it. Keep
// the same depth test, ghost, shadows and exposure in all three passes.
export function guideMask(
  active: RendererController,
  normal: Uint8ClampedArray,
  capture: () => Uint8ClampedArray,
) {
  const circuit = active['marks']?.['mesh'];
  const marks = circuit ?? active['cityOverlays']?.['chevronMesh'];
  const samples: number[][] = [];
  if (!marks?.visible) return samples;
  let face = normal;
  if (circuit) {
    const original = circuit.geometry;
    const plain = original.clone();
    const idx = original.getIndex();
    // The face always starts with four triangles. The 1.31 controls
    // have one strip around it and the new bevel has two.
    if (!idx || (idx.count !== 18 * 48 && idx.count !== 18 * 84))
      throw Error('Unexpected chevron topology');
    const stride = idx.count / 18;
    const vertices = original.getAttribute('position').count / 18;
    if (stride === 48 ? vertices !== 12 : vertices !== 18 && vertices !== 24 && vertices !== 30)
      throw Error('Unexpected vertices');
    const triangles: number[] = [];
    for (let p = 0; p < idx.count; p += stride)
      for (let q = 0; q < 12; q++) {
        const k = idx.getX(p + q);
        if (k % vertices >= 6) throw Error('Unexpected outline vertex');
        triangles.push(k);
      }
    plain.setIndex(triangles);
    try {
      circuit.geometry = plain;
      face = capture();
    } finally {
      circuit.geometry = original;
      plain.dispose();
    }
  }
  try {
    marks.visible = false;
    const behind = capture();
    for (let i = 0; i < normal.length; i += 4) {
      let delta = 0;
      for (let c = i; c < i + 3; c++)
        delta = Math.max(delta, Math.abs(normal[c]! - behind[c]!), Math.abs(face[c]! - behind[c]!));
      if (delta > 1)
        samples.push([
          i / 4,
          normal[i]!,
          normal[i + 1]!,
          normal[i + 2]!,
          behind[i]!,
          behind[i + 1]!,
          behind[i + 2]!,
          face[i]!,
          face[i + 1]!,
          face[i + 2]!,
        ]);
    }
  } finally {
    marks.visible = true;
  }
  return samples;
}
