import * as THREE from 'three';
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import { materialOpacity, positionWorld, smoothstep, uniform, varying } from 'three/tsl';
import { opaqueCoverage } from './foliage';

// Distances from the car in metres. Start dimming the ground light
// separately from the bulb, halo and metal pole above it.
export const streetRanges = {
  paving: { full: 305, end: 408 },
  trim: { full: 204, end: 298 },
  furniture: { full: 202, end: 296 },
  trunk: { full: 283, end: 370 },
  lamp: { full: 270, end: 367 },
  signal: { full: 272, end: 339 },
  pool: { full: 171, end: 281 },
} as const;
type Band = (typeof streetRanges)[keyof typeof streetRanges];

// Tie coverage to the same world position as the cell selection. A turn,
// look-around or switch to the bonnet must not change the streaming radius.
export class StreetRange {
  readonly center = new THREE.Vector2();
  private readonly distance = positionWorld.xz.sub(uniform(this.center)).length();
  constructor(private readonly nodes: boolean) {}

  private coverage(band: Band) {
    // A distant railing can be narrower than a pixel. Its MSAA sample
    // may be inside even when the pixel centre is outside the triangle.
    // A row with zero weight at every vertex must stay zero there.
    return varying(smoothstep(band.full, band.end, this.distance).oneMinus()).clamp();
  }

  surface(band: Band, options: THREE.MeshStandardMaterialParameters) {
    if (!this.nodes) return new THREE.MeshStandardMaterial(options);
    const material = new MeshStandardNodeMaterial();
    material.setValues(options);
    const coverage = this.coverage(band);
    material.maskNode = coverage.greaterThan(0);
    material.opacityNode = coverage;
    opaqueCoverage(material);
    return material;
  }

  light(band: Band, options: THREE.MeshBasicMaterialParameters) {
    if (!this.nodes) return new THREE.MeshBasicMaterial(options);
    const material = new MeshBasicNodeMaterial();
    material.setValues(options);
    const coverage = this.coverage(band);
    material.maskNode = coverage.greaterThan(0);
    material.opacityNode = coverage.mul(materialOpacity);
    if (!material.transparent) opaqueCoverage(material);
    return material;
  }
}
