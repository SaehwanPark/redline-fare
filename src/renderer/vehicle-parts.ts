import * as THREE from 'three';
import { lampLift } from './lamp-lift';
import type { Cockpit } from './cockpit';
import type { CarId } from '../shared/fleet';
import { readMedia, type VehicleMedia } from '../shared/vehicle-media';
import type { BuiltVehicleMeshes } from './vehicle-rig';
import type { ActiveRenderer } from './create-renderer';
import { decodeMaps, decodeModel, releaseModel, type SurfaceMaps } from './vehicle-decoder';

// The legacy vehicle owns the contact solver, signal materials and view
// switches. Attach only the replacement surfaces and wheel assemblies.
export function parts(
  root: THREE.Group,
  vehicle: BuiltVehicleMeshes,
  expected: CarId = 'fr_coupe',
  strict = true,
) {
  function node(name: string) {
    const part = root.getObjectByName(name);
    if (!part) throw Error('Missing vehicle part ' + name);
    return part;
  }
  const coupe = node('Coupe');
  if (coupe.userData.model !== expected) throw Error('Wrong vehicle');
  const body = node('Body');
  const lift = lampLift(body, strict && expected === 'nsx');
  const plate = vehicle.plateMesh.clone();
  const bounds = new THREE.Box3().setFromObject(node('Registration'));
  bounds.getCenter(plate.position);
  plate.position.z = bounds.max.z + 0.001;
  plate.scale.set(
    (bounds.max.x - bounds.min.x) / plate.geometry.parameters.width,
    (bounds.max.y - bounds.min.y) / plate.geometry.parameters.height,
    1,
  );
  const wheels = ['FL', 'FR', 'RL', 'RR'].map((id, i) => {
    const steer = node('Steer_' + id),
      spin = node('Spin_' + id);
    if (spin.parent !== steer) throw Error('Disconnected wheel');
    return { steer, spin, pivot: vehicle.wheelPivots[i]!, base: vehicle.wheelSpinners[i]! };
  });
  const materials = new Map<string, THREE.Material>([
    ['Paint', vehicle.bodyMat],
    ['Glass', vehicle.glassMat],
    ['Stop', vehicle.brakeMat],
    ['Head', vehicle.headMat],
    ['Indicator', vehicle.hazardMat],
    ['Reverse', vehicle.reverseMat],
  ]);
  const borrowed = new Map<THREE.Mesh, THREE.Material>();
  const original = new Map<THREE.Object3D, boolean>();
  let metal: THREE.MeshStandardMaterial | undefined;
  root.traverse((mesh) => {
    if (!(mesh instanceof THREE.Mesh)) return;
    const material: THREE.Material = mesh.material;
    mesh.castShadow = mesh.receiveShadow = true;
    if (material.name === 'Ground' && material instanceof THREE.MeshStandardMaterial)
      metal = material;
    const live = materials.get(material.name);
    if (live) {
      if (live.vertexColors && !mesh.geometry.hasAttribute('color')) {
        const count = mesh.geometry.getAttribute('position').count;
        mesh.geometry.setAttribute(
          'color',
          new THREE.BufferAttribute(new Float32Array(count * 3).fill(1), 3),
        );
      }
      borrowed.set(mesh, material);
    }
  });
  if (!metal) throw Error('Missing surface layer');
  const ground: THREE.MeshStandardMaterial = metal;
  let maps: SurfaceMaps | undefined;
  function hide(part: THREE.Object3D) {
    original.set(part, part.visible);
    part.visible = false;
  }
  const cabin = root.getObjectByName('Cabin');
  const parent = cabin?.parent;
  const trim = cabin?.getObjectByName('InnerTrim');
  if (trim) trim.visible = false;
  const wheel = cabin?.getObjectByName('Handwheel');
  if (cabin && (!parent || !wheel)) throw Error('Missing driver assembly');
  let installed: Cockpit | undefined;
  function display(inside?: Cockpit) {
    if (!cabin || !wheel || !parent || installed === inside) return;
    if (installed) {
      installed.useStock();
      parent.add(cabin);
    }
    if (trim) trim.visible = !!inside;
    if (inside) inside.useModel(cabin, wheel);
    installed = inside;
  }
  function animate(inside?: Cockpit, lights?: boolean, dt = 0) {
    if (lights !== undefined) lift?.(lights, dt);
    display(inside);
    for (let i = 0; i < 4; i++) {
      const w = wheels[i]!;
      w.spin.rotation.x = w.base.rotation.x;
    }
  }
  return {
    id: expected,
    finish(textures: SurfaceMaps) {
      maps = textures;
      ground.map = textures.grain;
      ground.roughnessMap = textures.finish;
      ground.needsUpdate = true;
    },
    attach() {
      for (const [mesh, source] of borrowed) mesh.material = materials.get(source.name)!;
      for (const part of vehicle.bodyTiltGroup.children) hide(part);
      body.add(plate);
      vehicle.bodyTiltGroup.add(body);
      for (const { steer, pivot, base } of wheels) {
        hide(base);
        steer.position.set(0, 0, 0);
        // The parent scales the fallback reference tyre; the new axle
        // already has authored dimensions in metres.
        steer.scale.set(1, 1, 1).divide(pivot.scale);
        pivot.add(steer);
      }
      animate();
    },
    animate,
    dispose() {
      display();
      for (const [part, visible] of original) part.visible = visible;
      for (const [mesh, source] of borrowed) mesh.material = source;
      plate.removeFromParent();
      coupe.add(body);
      for (const w of wheels) coupe.add(w.steer);
      maps?.grain.dispose();
      maps?.finish.dispose();
      releaseModel(root);
    },
  };
}
export type VehicleParts = ReturnType<typeof parts>;

export async function prepareVehicle(
  media: Pick<VehicleMedia, 'shell' | 'grain' | 'finish'>,
  vehicle: BuiltVehicleMeshes,
  renderer: ActiveRenderer,
  signal: AbortSignal,
  id: CarId,
) {
  const [geometry, color, roughness] = await Promise.all([
    readMedia(media.shell, signal),
    readMedia(media.grain, signal),
    readMedia(media.finish, signal),
  ]);
  const root = await decodeModel(geometry);
  try {
    signal.throwIfAborted();
    if (id !== 'fr_coupe' && !root.getObjectByName('Cabin')?.getObjectByName('InnerTrim'))
      throw Error('Missing cockpit');
    const prepared = parts(root, vehicle, id);
    prepared.finish(await decodeMaps(renderer, color, roughness, signal));
    return prepared;
  } catch (error) {
    releaseModel(root);
    throw error;
  }
}
