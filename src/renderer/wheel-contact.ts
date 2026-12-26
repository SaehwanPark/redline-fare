import type { GridContact } from './grid-contact';
import * as THREE from 'three';
import type { WheelSnapshot } from '../shared/types';
import type { Disposable } from './mesh-batch';

export type WheelContact = Pick<
  WheelSnapshot,
  'suspensionLength' | 'grounded' | 'worldPos' | 'contactNormal' | 'steerAngleRad' | 'spinAngleRad'
>;

// All four footprints share one draw. Each corner lies on the individual
// wheel's contact plane, so the inside and outside tyres can straddle a kerb.
function patches(resources: Disposable[]) {
  const size = 64;
  const rgba = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const u = (2 * ((i % size) + 0.5)) / size - 1;
    const v = (2 * (Math.floor(i / size) + 0.5)) / size - 1;
    rgba[i * 4 + 3] = Math.round(243 * Math.max(0, 1 - u * u - v * v) ** 2);
  }
  const map = new THREE.DataTexture(rgba, size, size);
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false });
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(new Float32Array(4 * 4 * 3), 3).setUsage(
    THREE.DynamicDrawUsage,
  );
  const uv: number[] = [],
    indices: number[] = [];
  for (let j = 0; j < 16; j += 4) {
    uv.push(0, 0, 0, 1, 1, 1, 1, 0);
    indices.push(j, j + 1, j + 2, j, j + 2, j + 3);
  }
  geometry.setAttribute('position', position);
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  resources.push(geometry, material, map);
  return { mesh, position };
}

export function wheelContacts(root: THREE.Group, resources: Disposable[]) {
  const { mesh, position } = patches(resources);
  const up = new THREE.Vector3(),
    normal = new THREE.Vector3();
  const delta = new THREE.Vector3(),
    right = new THREE.Vector3(),
    back = new THREE.Vector3();
  const steer = new THREE.Quaternion(),
    camber = new THREE.Quaternion();
  const localY = new THREE.Vector3(0, 1, 0);
  let count = 0;

  function place(
    pivot: THREE.Group,
    spinner: THREE.Group,
    offset: THREE.Vector3,
    rest: number,
    radius: number,
    wheel: Readonly<WheelContact>,
    parked: boolean | GridContact = false,
  ) {
    const centre = pivot.position;
    centre.copy(offset);
    if (wheel.grounded) centre.y += rest - wheel.suspensionLength;
    centre.applyQuaternion(root.quaternion).add(root.position);
    steer.setFromAxisAngle(localY, wheel.steerAngleRad);
    pivot.quaternion.multiplyQuaternions(root.quaternion, steer);
    spinner.rotation.x = -wheel.spinAngleRad;
    if (!wheel.grounded && !parked) return;

    up.copy(localY).applyQuaternion(root.quaternion);
    if (wheel.grounded) normal.copy(wheel.contactNormal).normalize();
    else normal.copy(localY);
    const distance =
      !wheel.grounded && typeof parked !== 'boolean'
        ? parked.distance(centre, up, normal)
        : centre.y;
    const cosine = normal.dot(up);
    // A ray starting inside an obstacle can return a zero normal. Never
    // project a wheel along a near-horizontal ray onto a vertical wall.
    if (cosine < 0.5) return;
    if (!wheel.grounded) {
      // Tick zero has no contact data yet. Only compress a tyre that can
      // physically reach the start plane within its suspension travel.
      const lift = (radius - distance) / cosine;
      if (!Number.isFinite(lift) || lift < 0 || lift > rest - 0.02) return;
      centre.addScaledVector(up, lift);
    } else {
      // The contact is sampled before the 120 Hz step. Reproject the current
      // interpolated mount onto its tangent instead of copying a stale XZ.
      delta.copy(centre).sub(wheel.worldPos);
      delta.y += radius;
      const correction = (radius - delta.dot(normal)) / cosine;
      // Allow up to 12 mm for a separating contact during the final fraction
      // of a tick. At the next airborne sample the wheel returns to full droop.
      centre.addScaledVector(
        up,
        THREE.MathUtils.clamp(
          correction,
          wheel.suspensionLength - rest - 0.012,
          wheel.suspensionLength - 0.02,
        ),
      );
    }
    camber.setFromUnitVectors(up, normal);
    pivot.quaternion.premultiply(camber);

    right.set(0.27, 0, 0).applyQuaternion(pivot.quaternion);
    back.set(0, 0, 0.365).applyQuaternion(pivot.quaternion);
    delta.copy(centre).addScaledVector(normal, -radius + 0.009);
    for (let j = 0; j < 4; j++) {
      const a = j < 2 ? -1 : 1,
        b = j === 1 || j === 2 ? 1 : -1;
      const index = 3 * (4 * count + j);
      position.array[index] = delta.x + right.x * a + back.x * b;
      position.array[index + 1] = delta.y + right.y * a + back.y * b;
      position.array[index + 2] = delta.z + right.z * a + back.z * b;
    }
    count++;
  }
  function finish() {
    mesh.visible = count > 0;
    mesh.geometry.setDrawRange(0, count * 6);
    position.needsUpdate = true;
    const active = count;
    count = 0;
    return active;
  }
  return { mesh, place, finish };
}
