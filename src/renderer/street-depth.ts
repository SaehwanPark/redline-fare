import { AlwaysDepth, type BufferGeometry, type Mesh, type Material } from 'three';

// Draw the opaque Philadelphia street before the city and vehicle meshes.
// These are coplanar layers of one surface. A depth bias on the 2 km plane
// can bury an entire lane at grazing angles. Finish the road in explicit
// order and leave the resulting depth for buildings, kerbs and wheels.
const order = {
  ground: -27,
  asphalt: -26,
  setts: -25,
  rails: -24,
  lane: -23,
  markings: -22,
  pothole: -21,
} as const;

export function streetDepth(mesh: Mesh<BufferGeometry, Material>, surface: keyof typeof order) {
  mesh.name = 'street ' + surface;
  mesh.renderOrder = order[surface];
  mesh.material.depthFunc = AlwaysDepth;
}
