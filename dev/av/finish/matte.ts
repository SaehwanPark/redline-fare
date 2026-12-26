import * as T from 'three';
import type { BuiltVehicleMeshes } from '../../../src/renderer/vehicle-rig';

// Author separate diffuse floors for adjacent trim pieces and low spill
// in the returning faces. Use physical roughness for the hard highlights.
const materials: Record<string, [number, number, number]> = {
  Leather: [0.49, 0.02, 0x292a30],
  Suede: [0.9, 0.01, 0x333238],
  Satin: [0.38, 0.18, 0x262832],
  Ceramic: [0.27, 0.23, 0x13151a],
  Felt: [0.97, 0, 0x101119],
  Enamel: [0.17, 0.26, 0x101214],
  Tyre: [0.88, 0.02, 0x0d0d0e],
  Rubber: [0.73, 0.01, 0x15171c],
  Gasket: [0.63, 0.01, 0x08090e],
  Brightwork: [0.24, 0.78, 0x27262a],
  Forged: [0.33, 0.72, 0x1b1c21],
  LensShell: [0.19, 0.15, 0x320209],
  Optic: [0.13, 0.28, 0x1c2733],
  BlackChrome: [0.26, 0.64, 0x13151a],
};
export function matte(v: BuiltVehicleMeshes) {
  v.bodyMat.roughness = 0.264;
  v.bodyMat.metalness = 0.44;
  v.bodyMat.clearcoat = 0.93;
  v.glassMat.ior = 1.57;
  v.glassMat.roughness = 0.126;
  v.glassMat.color.setHex(0x1a2b38);
  v.brakeMat.color.setHex(0x780617);
  v.brakeMat.emissive.setHex(0xec1722);
  v.brakeMat.metalness = 0.15;
  v.reverseMat.color.setHex(0x948c89);
  for (const piece of [v.bodyTiltGroup, ...v.wheelPivots]) {
    piece.traverseVisible((m) => {
      if (!(m instanceof T.Mesh) || !(m.material instanceof T.MeshStandardMaterial)) return;
      const mat = m.material;
      const entry = materials[mat.name];
      if (!entry) return;
      mat.roughness = entry[0];
      mat.metalness = entry[1];
      mat.emissive.setHex(entry[2]);
      const g = m.geometry as T.BufferGeometry;
      if (g.hasAttribute('color') || !['Satin', 'Leather', 'Suede', 'Felt'].includes(mat.name))
        return;
      const normal = g.getAttribute('normal');
      const values = new T.BufferAttribute(new Float32Array(normal.count * 3), 3);
      for (let i = 0; i < normal.count; i++) {
        const factor = 0.81 + 0.19 * normal.getY(i);
        values.setXYZ(i, factor, factor, factor);
      }
      g.setAttribute('color', values);
      mat.vertexColors = true;
    });
  }
}
