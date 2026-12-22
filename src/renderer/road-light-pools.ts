import * as THREE from 'three';
import type { StreetLamp } from '../shared/street-layout';
import type { PoleSnapshot } from '../shared/types';
import { NearbyInstances } from './nearby-instances';
import { streetRanges } from './street-range';

const offset = -3.27;
const { full, end } = streetRanges.pool;

// Fade a pool as one lamp, with its centre below the fixture. Retain
// the original additive material for exact near-field WebGL2 coverage.
export class RoadLightPools extends NearbyInstances {
  private readonly unlit = new Float32Array(this.mesh.instanceColor!.array.length);
  private matrixVersion = -1;
  private lastX = Infinity;
  private lastZ = Infinity;

  constructor(
    entries: readonly StreetLamp[],
    material: THREE.MeshBasicMaterial,
    private readonly focus: THREE.Vector2,
  ) {
    super(
      entries,
      new THREE.PlaneGeometry(14, 18).rotateX(-Math.PI / 2).translate(offset, 0.037, 0),
      material,
      streetRanges.pool,
    );
  }

  override update(x: number, z: number, time = 0, poles?: PoleSnapshot) {
    super.update(x, z, time, poles);
    const matrices = this.mesh.instanceMatrix;
    const colours = this.mesh.instanceColor!;
    const cx = this.focus.x,
      cz = this.focus.y;
    if (this.matrixVersion !== matrices.version) {
      // A cell change or a broken pole can reorder the active lights.
      // Start every fade from the tile tint, never from the previous frame.
      this.unlit.set(colours.array);
      this.matrixVersion = matrices.version;
    } else if (this.lastX === cx && this.lastZ === cz) return;
    this.lastX = cx;
    this.lastZ = cz;

    fade(this.unlit, matrices.array, colours.array, this.mesh.count, this.focus);
    colours.needsUpdate = true;
  }
}

// Keep the numeric loop separate from the tile update. Pass the shared
// focus object so V8 need not box its coordinates on every call.
function fade(
  unlit: Float32Array,
  data: THREE.TypedArray,
  output: THREE.TypedArray,
  count: number,
  focus: THREE.Vector2,
) {
  const cx = focus.x,
    cz = focus.y;
  for (let i = 0; i < count; i++) {
    const m = i * 16,
      k = i * 3;
    const dx = data[m + 12]! + offset * data[m]! - cx;
    const dz = data[m + 14]! + offset * data[m + 2]! - cz;
    const distance = dx * dx + dz * dz;
    let weight = 1;
    if (distance >= end * end) weight = 0;
    else if (distance > full * full) {
      const t = (end - Math.sqrt(distance)) / (end - full);
      weight = t * t * (3 - 2 * t);
    }
    output[k] = unlit[k]! * weight;
    output[k + 1] = unlit[k + 1]! * weight;
    output[k + 2] = unlit[k + 2]! * weight;
  }
}
