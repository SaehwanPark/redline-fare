import * as THREE from 'three';
import { readMedia, mediaFor, MediaSlot } from '../../../src/shared/vehicle-media';
import { parts, prepareVehicle, type VehicleParts } from '../../../src/renderer/vehicle-parts';
import { decodeModel, decodeMaps } from '../../../src/renderer/vehicle-decoder';
import { scene } from './scene';

export type Policy = 'warm' | 'owner' | 'staged' | 'atomic' | 'wrap' | 'insert';
export async function compare(policy: Policy) {
  // Start from a different chassis so the candidate under test owns all requests.
  const s = await scene('ff_compact');
  s.change('fr_coupe');
  const { controller, vehicle, renderer } = s;
  controller['media'].clear();
  const media = mediaFor('fr_coupe')!;
  const req = new AbortController();
  const build = (signal: AbortSignal) =>
    prepareVehicle(media, vehicle, renderer, signal, 'fr_coupe');
  const owner = new MediaSlot<VehicleParts>();
  const captures: Record<string, string> = {};
  let partial: VehicleParts | undefined;
  const at = (name: string) => {
    (partial ?? owner.current)?.animate();
    captures[name] = s.draw();
  };
  const grid = () => {
    for (let i = 0; i < 25; i++) s.paint();
  };
  const drive = (count: number, brake = false) => {
    for (let i = 0; i < count; i += 2) {
      s.step(2, brake);
      if (i < count - 2) s.paint();
    }
  };
  try {
    if (policy === 'wrap' || policy === 'insert') {
      partial = await build(req.signal);
      partial.attach();
      const assembly = vehicle.bodyTiltGroup.getObjectByName('Body')!;
      const metal = assembly.getObjectByName('Registration');
      const label = assembly.children.find(
        (item) => item instanceof THREE.Mesh && item.geometry === vehicle.plateMesh.geometry,
      )!;
      if (!(metal instanceof THREE.Mesh)) throw Error('Missing registration');
      const source = metal.material;
      if (policy === 'wrap') {
        metal.material = vehicle.plateMesh.material;
        label.visible = false;
      }
      try {
        grid();
        drive(10);
        at('start');
        drive(242);
        drive(16, true);
        at('brake');
      } finally {
        metal.material = source;
      }
    } else if (policy === 'warm' || policy === 'owner') {
      // A completed selection preview is available before entry. The alternative
      // is a cold start with the request held until after the first input.
      if (policy === 'warm') {
        partial = await build(req.signal);
        partial.attach();
      }
      grid();
      drive(10);
      at('start');
      if (policy === 'owner') await owner.replace(build);
      if (!partial && !owner.current) throw Error('Cold start failed');
      drive(242);
      at('roll');
      drive(16, true);
      at('brake');
    } else {
      const broken = { ...media, finish: { ...media.finish, sha256: '0'.repeat(64) } };
      if (policy === 'staged') {
        const signal = req.signal;
        partial = parts(await decodeModel(await readMedia(broken.shell, signal)), vehicle);
        partial.attach();
        try {
          const maps = await Promise.all([
            readMedia(broken.grain, signal),
            readMedia(broken.finish, signal),
          ]);
          partial.finish(await decodeMaps(renderer, maps[0], maps[1], signal));
          throw Error('Fault did not fire');
        } catch (error) {
          if (!(error instanceof Error) || error.message !== 'Vehicle file mismatch') throw error;
        }
      } else {
        await owner.replace((signal) =>
          prepareVehicle(broken, vehicle, renderer, signal, 'fr_coupe'),
        );
        if (owner.current) throw Error('Defective pack attached');
      }
      grid();
      drive(10);
      s.paint();
      drive(242);
      at('roll');
      drive(16, true);
      at('brake');
    }
    return { backend: renderer.backendName, trace: s.trace, captures };
  } finally {
    req.abort();
    partial?.dispose();
    owner.dispose();
    s.dispose();
  }
}
