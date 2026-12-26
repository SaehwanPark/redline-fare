import * as THREE from 'three';
import type { Framing } from './view';

function vertices(root: THREE.Group) {
  root.updateWorldMatrix(true, true);
  const inv = root.matrixWorld.clone().invert();
  const local = new THREE.Matrix4(),
    pt = new THREE.Vector3();
  const out: number[] = [];
  root.traverseVisible((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    local.multiplyMatrices(inv, o.matrixWorld);
    const positions = o.geometry.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
      pt.fromBufferAttribute(positions, i).applyMatrix4(local);
      if (pt.z > 0) out.push(Math.abs(pt.x), pt.y, pt.z);
    }
  });
  return out;
}

// Fit the bottom edge of the visible shell first. The support point
// for width may be a lamp, the wheel arch, the wing or a mirror.
export const support: Framing = ({ p, t, vehicle, aspect, grade }) => {
  const shape = vertices(vehicle.bodyTiltGroup);
  const height = 2.06 + 0.12 * t + Math.min(1, Math.abs(grade) * 12);
  const degrees = 54 + 11 * t;
  const tangent = Math.tan((degrees * Math.PI) / 360);
  const bottom = Math.atan(0.875 * tangent);
  const span = 0.19 - 0.025 * t + 0.098 * (p.halfWidthM - 0.9);
  let lo = 4,
    hi = 12,
    back = 0,
    pitch = 0;
  for (let pass = 0; pass < 14; pass++) {
    back = (lo + hi) / 2;
    let low = 0;
    for (let k = 0; k < shape.length; k += 3)
      low = Math.max(low, (height - shape[k + 1]!) / (back - shape[k + 2]!));
    pitch = Math.atan(low) - bottom;
    const c = Math.cos(pitch),
      s = Math.sin(pitch);
    let ratio = 0;
    for (let k = 0; k < shape.length; k += 3)
      ratio = Math.max(
        ratio,
        shape[k]! / ((back - shape[k + 2]!) * c + (height - shape[k + 1]!) * s),
      );
    if (ratio > span * tangent * aspect) lo = back;
    else hi = back;
  }
  const focus = 9;
  return { back, height, focus, degrees, aim: height - (back + focus) * Math.tan(pitch) };
};
