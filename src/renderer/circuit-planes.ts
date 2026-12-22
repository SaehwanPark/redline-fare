import * as THREE from 'three';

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
