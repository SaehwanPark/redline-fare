import type { Vector3, Mesh } from 'three';
import { shadowLift } from '../../../src/renderer/circuit-shadow';

// The geometric plane carrying the footprint extends under all corners.
export function tangent(blob: Mesh) {
  return (p: Vector3, _up: Vector3, normal: Vector3) => {
    normal.set(0, 1, 0).applyQuaternion(blob.quaternion);
    const base = blob.position;
    return (
      (p.x - base.x) * normal.x + (p.y - base.y + shadowLift) * normal.y + (p.z - base.z) * normal.z
    );
  };
}
