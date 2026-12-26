import type { BuiltVehicleMeshes } from '../../../src/renderer/vehicle-rig';
import { MeshPhysicalNodeMaterial, type Node } from 'three/webgpu';
import {
  dot,
  mix,
  normalView,
  positionViewDirection,
  reflectVector,
  smoothstep,
  vec3,
  vec4,
} from 'three/tsl';

// Broad, coherent upper sky in the clear layer. Keep Fresnel separate
// from local detail; thin windows transmit more in a normal view.
export function glaze(v: BuiltVehicleMeshes) {
  const coat = v.bodyMat,
    glass = v.glassMat;
  coat.roughness = 0.196;
  coat.clearcoat = 1;
  coat.clearcoatRoughness = 0.057;
  coat.metalness = 0.61;
  glass.ior = 1.53;
  glass.transparent = true;
  glass.depthWrite = false;
  glass.opacity = 0.73;
  glass.roughness = 0.083;
  glass.clearcoat = 0.86;
  for (const m of [coat, glass]) {
    if (!(m instanceof MeshPhysicalNodeMaterial) || !m.outputNode) continue;
    const base = m.outputNode as Node<'vec4'>;
    const up = smoothstep(-0.07, 0.13, reflectVector.y).mul(
      smoothstep(0.18, 0.51, reflectVector.y).oneMinus(),
    );
    const glancing = dot(normalView, positionViewDirection).abs().oneMinus().pow(2);
    const strip = up.mul(glancing.mul(0.33).add(m === coat ? 0.095 : 0.26));
    const hue = vec3(0.51, 0.7, 0.93).mul(base.rgb.add(0.11));
    const alpha = m === glass ? glancing.mul(0.31).add(0.67) : base.a;
    m.outputNode = vec4(mix(base.rgb, hue, strip), alpha);
    m.needsUpdate = true;
  }
}
