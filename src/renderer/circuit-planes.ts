import * as THREE from 'three';
import type { Node } from 'three/webgpu';
import {
  cameraProjectionMatrix,
  cameraWorldMatrix,
  cameraPosition,
  cameraViewMatrix,
  attribute,
  varying,
  screenCoordinate,
  screenSize,
  positionView,
  vec4,
  vec3,
  vec2,
  select,
} from 'three/tsl';

// A flat varying is read from just one vertex per triangle. Give that corner
// a unique slot, then let all other corners reuse the same positions,
// colours and smooth normals. Keep winding, cell assignment and face order.
export function terrainPlanes(source: THREE.BufferGeometry, corner: 0 | 2) {
  const index = source.index!;
  const positions = source.getAttribute('position');
  const normals = source.getAttribute('normal');
  const colours = source.getAttribute('color');
  const faces = index.count / 3;
  const shared = new Int32Array(positions.count).fill(-1);
  for (let i = 0; i < faces; i++) shared[index.getX(i * 3 + corner)] = i;
  let count = faces;
  for (let j = 0; j < shared.length; j++) if (shared[j]! < 0) shared[j] = count++;

  const position = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
  const normal = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
  const color = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
  const plane = new THREE.BufferAttribute(new Float32Array(count * 4), 4);
  const ids = count > 65535 ? new Uint32Array(index.count) : new Uint16Array(index.count);

  function transfer(dst: number, src: number) {
    position.setXYZ(dst, positions.getX(src), positions.getY(src), positions.getZ(src));
    normal.setXYZ(dst, normals.getX(src), normals.getY(src), normals.getZ(src));
    color.setXYZ(dst, colours.getX(src), colours.getY(src), colours.getZ(src));
  }
  for (let j = 0; j < shared.length; j++) if (shared[j]! >= faces) transfer(shared[j]!, j);

  const a = new THREE.Vector3(),
    ab = new THREE.Vector3(),
    ac = new THREE.Vector3();
  for (let i = 0; i < faces; i++) {
    const k = i * 3;
    transfer(i, index.getX(k + corner));
    for (let j = 0; j < 3; j++) ids[k + j] = j === corner ? i : shared[index.getX(k + j)]!;
    a.fromBufferAttribute(positions, index.getX(k));
    ab.fromBufferAttribute(positions, index.getX(k + 1)).sub(a);
    ac.fromBufferAttribute(positions, index.getX(k + 2)).sub(a);
    ab.cross(ac).normalize();
    plane.setXYZW(i, ab.x, ab.y, ab.z, ab.dot(a));
  }
  const mesh = new THREE.BufferGeometry();
  mesh.setIndex(new THREE.BufferAttribute(ids, 1));
  mesh.setAttribute('position', position);
  mesh.setAttribute('normal', normal);
  mesh.setAttribute('color', color);
  mesh.setAttribute('groundPlane', plane);
  return mesh;
}

// Reconstruct the ground at the pixel centre. Derivatives across narrow
// triangles can select different texels under the fence or tree canopy.
export function projectSurface() {
  const focal = cameraProjectionMatrix
    .mul(vec4(0, 1, 0, 0))
    .y.mul(screenSize.y)
    .mul(0.5);
  const xy = screenCoordinate.floor().add(0.5).sub(screenSize.mul(0.5)).mul(vec2(1, -1));
  const ray = vec3(xy.div(focal), -1);
  const plane = varying(attribute('groundPlane', 'vec4')).setInterpolation('flat');
  const normal = cameraViewMatrix.mul(vec4(plane.xyz, 0)).xyz;
  const slope = normal.dot(ray);
  const safe = select(slope.lessThan(0), slope.min(-0.01), slope.max(0.01));
  // Bound extrapolation on a ridge seen almost edge on.
  const depth = positionView.z.negate();
  const distance = plane.w
    .sub(plane.xyz.dot(cameraPosition))
    .div(safe)
    .clamp(depth.mul(0.95), depth.mul(1.05));
  const point = cameraWorldMatrix.mul(vec4(ray.mul(distance), 1)).xyz;
  // The derivatives of the ray/plane intersection keep the long and short
  // axes of the projected pixel distinct on the steeper cuttings.
  const gradient = (step: Node<'vec3'>) =>
    cameraWorldMatrix.mul(
      vec4(
        step
          .sub(ray.mul(normal.dot(step).div(safe)))
          .mul(distance)
          .div(focal),
        0,
      ),
    ).xz;
  return { point, dx: gradient(vec3(1, 0, 0)), dy: gradient(vec3(0, 1, 0)) };
}

// Road quads are split A C D / A D B, with the next band starting
// at C and D. Use A and B as the two flat data sources. Rotate each
// triangle without changing the winding or duplicating any vertices.
export function roadPlanes(geo: THREE.BufferGeometry, corner: 0 | 2) {
  const source = geo.index!,
    indices = source.clone();
  const p = geo.getAttribute('position'),
    uv = geo.getAttribute('uv');
  const plane = new THREE.BufferAttribute(new Float32Array(4 * p.count), 4);
  const slope = new THREE.BufferAttribute(new Float32Array(4 * p.count), 4);
  const a = new THREE.Vector3(),
    ab = new THREE.Vector3(),
    ac = new THREE.Vector3();
  for (let i = 0; i < source.count; i += 3) {
    const x = source.getX(i),
      y = source.getX(i + 1),
      z = source.getX(i + 2);
    const first = i % 6 === 0 ? 0 : 2;
    const id = source.getX(i + first);
    for (let j = 0; j < 3; j++)
      indices.setX(i + j, source.getX(i + ((j + first + 3 - corner) % 3)));
    a.fromBufferAttribute(p, x);
    ab.fromBufferAttribute(p, y).sub(a);
    ac.fromBufferAttribute(p, z).sub(a);
    // Map an XZ pixel footprint to lateral metres and arc length.
    const det = ab.x * ac.z - ab.z * ac.x;
    const ub = uv.getX(y) - uv.getX(x),
      uc = uv.getX(z) - uv.getX(x);
    const vb = uv.getY(y) - uv.getY(x),
      vc = uv.getY(z) - uv.getY(x);
    // An edge-on or collapsed patch has no invertible XZ mapping.
    // Keep the allocated zero derivatives in that case.
    if (Math.abs(det) > 1e-8)
      slope.setXYZW(
        id,
        (ub * ac.z - uc * ab.z) / det,
        (uc * ab.x - ub * ac.x) / det,
        (vb * ac.z - vc * ab.z) / det,
        (vc * ab.x - vb * ac.x) / det,
      );
    ab.cross(ac).normalize();
    plane.setXYZW(id, ab.x, ab.y, ab.z, ab.dot(a));
  }
  geo.setAttribute('groundPlane', plane);
  geo.setAttribute('roadSlope', slope);
  geo.setIndex(indices);
  return source;
}
