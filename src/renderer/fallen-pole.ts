import * as THREE from 'three';
import type { FallenPole, PoleSnapshot } from '../shared/types';

export function fallenPole(poles: PoleSnapshot | undefined, id: string) {
  if (!poles) return;
  for (let i = 0; i < poles.fallen.length; i++) {
    const p = poles.fallen[i]!;
    if (p.id === id) return p;
  }
}

const axis = new THREE.Vector3();
const tilted = new THREE.Matrix4();
export const FALL_SEC = 0.51;

/** Rotate the whole casing about its foot in the direction of impact.
 * Stop short of the pavement when the long arm is on the downhill side.
 * The returned scratch matrix must be copied before the next call. */
export function bendPole(base: THREE.Matrix4, p: FallenPole, time: number, signal: boolean) {
  const x = base.elements[0]!,
    z = base.elements[2]!;
  const downhill = Math.max(0, -x * p.dirX - z * p.dirZ);
  const limit = Math.min(
    1.48,
    Math.atan2(signal ? 4.44 : 7.22, 0.31 + downhill * (signal ? 4.4 : 3.8)),
  );
  const t = Math.max(0, Math.min(1, (time - p.at) / FALL_SEC));
  // A sharp kick at contact clears the bonnet before the arm settles.
  const u = t / 0.8;
  const progress = t < 0.8 ? u * (1.65 - 0.65 * u) : 1 - Math.sin((t - 0.8) * 5 * Math.PI) * 0.04;
  axis.set(p.dirZ, 0, -p.dirX);
  return tilted
    .makeRotationAxis(axis, limit * progress)
    .multiply(base)
    .copyPosition(base);
}
