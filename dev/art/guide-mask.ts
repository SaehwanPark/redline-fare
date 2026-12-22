import type { RendererController } from '../../src/renderer/renderer-controller';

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
    const vertices = stride === 48 ? 12 : 18;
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
