import * as THREE from 'three';
import type { Track, TrackPosition } from '../shared/circuit/track';

// The contact patch follows the road, even while the body rolls or pitches.
// Use the same grade and crossfall that generated the track mesh.
export class CircuitContact {
  private readonly bodyUp = new THREE.Vector3();
  private readonly normal = new THREE.Vector3();
  private readonly correction = new THREE.Quaternion();

  align(out: THREE.Quaternion, chassis: THREE.Quaternion, loc: TrackPosition) {
    const { points, length } = loc.track;
    const a = points[loc.index]!,
      b = points[(loc.index + 1) % points.length]!;
    const t = (loc.s - a.s) / ((loc.track.closed ? b.s || length : b.s) - a.s);
    this.alignAt(out, chassis, loc.track, loc.index, t);
  }

  alignAt(
    out: THREE.Quaternion,
    chassis: THREE.Quaternion,
    { points }: Track,
    index: number,
    t: number,
  ) {
    const a = points[index]!,
      b = points[(index + 1) % points.length]!;
    const rx = a.rx + t * (b.rx - a.rx);
    const rz = a.rz + t * (b.rz - a.rz);
    const bank = a.bank + t * (b.bank - a.bank);
    const grade = a.grade + t * (b.grade - a.grade);
    this.normal.set(-bank * rx - grade * rz, 1, -bank * rz + grade * rx).normalize();
    this.bodyUp.set(0, 1, 0).applyQuaternion(chassis);
    this.correction.setFromUnitVectors(this.bodyUp, this.normal);
    out.multiplyQuaternions(this.correction, chassis);
  }
}
