import * as THREE from 'three';
import type { CornerGuide } from '../shared/circuit/guide';
import type { TrackPosition } from '../shared/circuit/track';

const COUNT = 18;
// One six-vertex face and two independent six-sided strips. Do not
// interpolate colours across the narrow triangles seen at the skyline.
const VERTICES = 30;
const shape = [
  -0.62, -0.33, 0, 0.02, 0.62, -0.33, -0.62, 0.15, 0, 0.53, 0.62, 0.15, -0.675, -0.437, 0, -0.055,
  0.675, -0.437, -0.675, 0.19, 0, 0.612, 0.675, 0.19,
];
const border = new THREE.Color(0x051423);
// At 100 m the original border covers less than half a pixel. Ramp the
// outer bevel with distance. Keep the coloured face and sampled track
// positions unchanged. The front and back thicknesses follow the bank.
const bevel = [-0.091, -0.09, 0, -0.092, 0.091, -0.09, -0.091, 0.065, 0, 0.084, 0.091, 0.065];
const contour = [0, 1, 2, 5, 4, 3, 0];
const tint = [0x60e5d6, 0xffcc3b, 0xff6243].map((c) => new THREE.Color(c));

// Keep the speed indication in the original colour. A lighter rim on
// the outside of the face reads against dark road and the shadow under
// a ghost. Leave a dark band behind it against sunlit concrete.
const rim = [0x84fff0, 0xffdf70, 0xff8861].map((c) => new THREE.Color(c));

// A short strip of chevrons anchored to the same banked cross-sections as the wheels.
export class GuideMarks {
  private readonly pos = new THREE.Float32BufferAttribute(COUNT * VERTICES * 3, 3);
  private readonly rgb = new THREE.Float32BufferAttribute(COUNT * VERTICES * 3, 3);
  private readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private cell = -1;
  private pace = -1;
  private lastS = -1;
  constructor(scene: THREE.Scene) {
    const geo = new THREE.BufferGeometry(),
      idx: number[] = [];
    for (let i = 0; i < COUNT; i++) {
      const k = i * VERTICES;
      idx.push(k, k + 1, k + 3, k + 3, k + 1, k + 4, k + 1, k + 2, k + 4, k + 4, k + 2, k + 5);
      // A bevel follows the original chevron without a second coplanar
      // overlay. The dark edge remains visible in the headlight hot spots.
      // The two strips share positions but not vertex colours. Even
      // the narrowest multisampled triangle has one constant tint.
      for (let ring = k + 6; ring < k + VERTICES; ring += 12) {
        for (let j = 0; j < 6; j++) {
          const a = ring + contour[j]!,
            b = ring + contour[j + 1]!;
          idx.push(a, b, b + 6, a, b + 6, a + 6);
        }
      }
    }
    this.pos.setUsage(THREE.DynamicDrawUsage);
    this.rgb.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.pos);
    geo.setAttribute('color', this.rgb);
    geo.setIndex(idx);
    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      forceSinglePass: true,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }
  update(advice: Readonly<CornerGuide> | null, loc: Readonly<TrackPosition>, speed: number) {
    this.mesh.visible = !!advice?.visible;
    if (!advice?.visible) return;
    const cell = loc.index - (loc.index % 2),
      pace = Math.round(speed);
    const changeTint = this.cell !== cell || this.pace !== pace;
    if (!changeTint && loc.s === this.lastS) return;
    this.lastS = loc.s;
    this.pace = pace;
    this.cell = cell;
    const { points } = loc.track;
    let count = COUNT;
    if (!loc.track.closed) {
      count = 0;
      while (count < COUNT && (points[cell + 4 + 2 * count]?.s ?? Infinity) < loc.track.length)
        count++;
      this.mesh.geometry.setDrawRange(0, count * 84);
    }
    for (let i = 0; i < count; i++) {
      const j = (cell + 4 + 2 * i) % points.length;
      const p = points[j]!;
      // At a grazing angle paint can drop below even an MSAA sample.
      // Incline the distant tips continuously, leaving the roots on the
      // surveyed surface. Ease in over the final two stations at the horizon.
      const metres = p.s >= loc.s ? p.s - loc.s : loc.track.length - loc.s + p.s;
      const t = Math.min(1, Math.max(0, (metres - 12) / 88));
      const fade = Math.min(1, Math.max(0, (122 - metres) / 12));
      const distance = t * t * (3 - 2 * t);
      const rise = 0.8 * distance * fade * fade * (3 - 2 * fade);
      const ratio = pace / advice.limits[j]!;
      const indication = ratio > 1.03 ? 2 : ratio > 0.91 ? 1 : 0;
      // Extend the colour partway into the bevel at range. Both strips
      // share the same slope, avoiding a second layer over the face.
      for (let v = 0; v < VERTICES; v++) {
        const c = v < 6 ? tint[indication]! : v < 18 ? rim[indication]! : border;
        const q = (v % 6) * 2;
        const w = v < 12 ? 0 : v < 24 ? 0.57 + 0.49 * distance : 1.61 - 0.146 * distance;
        const side = shape[q]! + w * (shape[q + 12]! - shape[q]! + bevel[q]! * distance),
          base = shape[q + 1]! + w * (shape[q + 13]! - shape[q + 1]!),
          along = base + w * bevel[q + 1]! * distance,
          k = i * VERTICES + v;
        this.pos.setXYZ(
          k,
          p.x + p.rx * side + p.rz * along,
          p.y + p.bank * side + p.grade * along + 0.05 + rise * (base - shape[13]!),
          p.z + p.rz * side - p.rx * along,
        );
        if (changeTint) this.rgb.setXYZ(k, c.r, c.g, c.b);
      }
    }
    this.pos.needsUpdate = true;
    if (changeTint) this.rgb.needsUpdate = true;
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
