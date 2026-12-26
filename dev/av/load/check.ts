import * as THREE from 'three';
import type { BuiltVehicleMeshes } from '../../../src/renderer/vehicle-rig';
import { mediaFor } from '../../../src/shared/vehicle-media';

export function ensure(test: unknown, label: string): asserts test {
  if (!test) throw Error(label);
}

export const tick = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
export async function until(ready: () => boolean, label: string) {
  const start = performance.now();
  while (!ready()) {
    ensure(performance.now() - start < 12000, 'Timeout ' + label);
    await tick();
  }
}

// Transfer the response first. In the late case the browser can no longer
// cancel that transfer. Hold the continuation until another driver owns it.
export function inject() {
  const real = window.fetch;
  const files = Object.values(mediaFor('fr_coupe')!).map((f) => f.path);
  let target = '',
    status = '',
    late: (() => void)[] = [];
  const signals: AbortSignal[] = [];
  const faults: string[] = [];
  window.fetch = async (path, init) => {
    const name = String(path).split('/').at(-1)!;
    if (
      !files.some((f) => f.endsWith('/' + name)) ||
      !target ||
      (target !== '*' && target !== name)
    )
      return real(path, init);
    const id = status;
    faults.push(id + ' ' + name);
    if (id === '404') return new Response(null, { status: 404 });
    const r = await real(path, init);
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (id === 'flip') bytes[bytes.length >> 1] = bytes[bytes.length >> 1]! ^ 0x80;
    else if (id === 'delay') {
      ensure(init?.signal, 'Abort handle');
      signals.push(init.signal);
      await new Promise<void>((resume) => late.push(resume));
    }
    return new Response(bytes.buffer);
  };
  return {
    set(file = '', fault = '') {
      target = file;
      status = fault;
    },
    get waiting() {
      return late.length;
    },
    faults,
    release() {
      ensure(late.length === 4 && signals.every((s) => s.aborted), 'Four abandoned fetches');
      for (const resume of late.reverse()) resume();
      late = [];
      signals.length = 0;
    },
    close() {
      window.fetch = real;
    },
  };
}

export function inspect(car: BuiltVehicleMeshes) {
  const body = car.bodyTiltGroup.getObjectByName('Body');
  ensure(body && !car.plateMesh.visible, 'Exclusive body');
  const pieces = new Set<THREE.Material | THREE.BufferGeometry | THREE.Texture>();
  const maps = new Set<THREE.Texture>();
  const borrowed: THREE.Material[] = [
    car.bodyMat,
    car.glassMat,
    car.hazardMat,
    car.headMat,
    car.brakeMat,
    car.reverseMat,
    car.plateMesh.material,
  ];
  const live = new Set<THREE.Material>();
  const scan = (o: THREE.Object3D) => {
    if (!(o instanceof THREE.Mesh)) return;
    if (o.geometry !== car.plateMesh.geometry) pieces.add(o.geometry);
    const m = o.material;
    if (borrowed.includes(m)) live.add(m);
    else pieces.add(m);
    if (m.name === 'Ground') {
      ensure(m.map?.isCompressedTexture && m.roughnessMap?.isCompressedTexture, 'Missing KTX2');
      ensure(
        m.map.colorSpace === 'srgb' &&
          m.roughnessMap.colorSpace === '' &&
          m.map.mipmaps.length === 11 &&
          m.roughnessMap.mipmaps.length === 11,
        'Channels or mip chain',
      );
      maps.add(m.map);
      maps.add(m.roughnessMap);
    }
  };
  body.traverseVisible(scan);
  const offsets: number[] = [];
  for (const [i, id] of ['FL', 'FR', 'RL', 'RR'].entries()) {
    const holder = car.wheelPivots[i]!;
    const spinner = car.wheelSpinners[i]!;
    const steer = holder.getObjectByName('Steer_' + id);
    const wheel = steer?.getObjectByName('Spin_' + id);
    ensure(steer && wheel && !spinner.visible, 'Wheel ' + id);
    ensure(Math.abs(wheel.rotation.x - spinner.rotation.x) < 1e-8, 'Spin ' + id);
    const centre = wheel.getWorldPosition(new THREE.Vector3());
    offsets.push(centre.distanceTo(holder.position));
    ensure(
      steer.getWorldScale(new THREE.Vector3()).distanceTo(new THREE.Vector3(1, 1, 1)) < 1e-6,
      'Scale ' + id,
    );
    steer.traverseVisible(scan);
  }
  ensure(
    Math.max(...offsets) < 1e-6 && maps.size === 2 && live.size === borrowed.length,
    'Registration ' + [...live].length,
  );
  const owned = new Set([...pieces, ...maps]);
  let disposed = 0,
    released = 0;
  const onRelease = () => released++;
  for (const m of borrowed) m.addEventListener('dispose', onRelease);
  for (const obj of owned) obj.addEventListener('dispose', () => disposed++);
  return () => {
    for (const m of borrowed) m.removeEventListener('dispose', onRelease);
    ensure(
      disposed === owned.size && released === 0,
      'Owned disposal ' + [owned.size, disposed, released],
    );
    ensure(
      !car.bodyTiltGroup.getObjectByName('Body') && car.wheelSpinners.every((p) => p.visible),
      'Restore fallback',
    );
    return { disposed, leased: live.size, maps: maps.size, offsets };
  };
}
