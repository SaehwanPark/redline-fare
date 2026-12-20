import * as THREE from 'three';
import { SeededRng } from '../shared/math';
import type { DistrictTag } from '../shared/road-graph';
import { MeshBatch } from './mesh-batch';

const forms = {
  oval: { spread: 1.14, radius: 1.46, rise: 2.74, height: 1.87 },
  vase: { spread: 1.6, radius: 1.37, rise: 2.11, height: 1.63 },
  spreading: { spread: 1.71, radius: 1.52, rise: 1.29, height: 1.38 },
  column: { spread: 0.74, radius: 1.19, rise: 3.91, height: 1.97 },
};
type Form = keyof typeof forms;
const avenues: Record<DistrictTag, readonly Form[]> = {
  center_city: ['oval', 'vase', 'column', 'oval', 'vase'],
  parkway: ['spreading', 'vase', 'oval', 'spreading', 'column', 'vase', 'spreading'],
  old_city: ['column', 'oval', 'vase', 'column', 'oval'],
  highway: ['spreading', 'oval', 'vase'],
};
export function canopyForm(district: DistrictTag, seed: number) {
  const choices = avenues[district];
  return choices[seed % choices.length]!;
}

// Layer a broken outer silhouette over the three main branches. Blend the
// facet normals toward the outward direction to soften the midday highlights.
export function crown(form: Form) {
  const leaves = new MeshBatch();
  const { spread, radius, rise, height } = forms[form];
  const rng = new SeededRng(Math.round(spread * 100));
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const tints = [0xb6c4be, 0xbdccab, 0xd1ddbd, 0xdfeca5, 0xf2edc6, 0xf6f2bf, 0xfffee1, 0xfff7ca];
  for (let i = 0; i < 8; i++) {
    const theta = i * 2.4 + rng.range(-0.27, 0.27);
    const high = i / 7;
    const size = radius * rng.range(0.8, 1.12);
    const reach =
      i === 7 ? 0 : spread * (form === 'vase' ? 0.75 + 0.35 * high : 1.11 - 0.35 * high);
    const y = 5.35 + high * rise + rng.range(-0.18, 0.16);
    const x = Math.cos(theta) * reach;
    const z = Math.sin(theta) * reach;
    const geo = new THREE.IcosahedronGeometry(1, 0);
    const p = geo.getAttribute('position');
    const normals = geo.getAttribute('normal');
    for (let k = 0; k < p.count; k++) {
      v.fromBufferAttribute(p, k);
      n.fromBufferAttribute(normals, k).lerp(v, 0.74).normalize();
      normals.setXYZ(k, n.x, n.y, n.z);
    }
    geo
      .scale(size, height * rng.range(0.78, 1.13), size * 0.92)
      .rotateZ(-0.26)
      .rotateY(-theta)
      .translate(x, y, z);
    leaves.add(geo, tints[i]!);
    if (i % 2 === 0 && i < 6) {
      const twig = new THREE.OctahedronGeometry(size * 0.6)
        .scale(0.95, rng.range(0.78, 1.28), 1.13)
        .rotateX(0.6)
        .rotateY(theta)
        .translate(
          x + Math.cos(theta + 0.6) * size * 0.69,
          y + rng.range(-0.77, 0.68),
          z + Math.sin(theta + 0.6) * size * 0.69,
        );
      leaves.add(twig, tints[i + 1]!);
    }
  }
  return leaves.build();
}
