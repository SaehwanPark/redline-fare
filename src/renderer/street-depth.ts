import type { Material } from 'three';

// Philadelphia has one flat collision plane. Keep the deck, rail heads
// and surface markings on it. Bias only the depth test, with the painted
// defects closest to the camera and the underlying ground farthest away.
// Integer depth bias works on both the WebGPU and WebGL2 render paths.
const layer = {
  pothole: 0,
  markings: 1,
  lane: 2,
  rails: 3,
  setts: 4,
  asphalt: 5,
  ground: 6,
} as const;

export function streetDepth(material: Material, surface: keyof typeof layer) {
  const rank = layer[surface];
  material.name = 'street ' + surface;
  material.polygonOffset = rank > 0;
  material.polygonOffsetUnits = rank * 4;
  material.polygonOffsetFactor = rank * 0.05;
}
