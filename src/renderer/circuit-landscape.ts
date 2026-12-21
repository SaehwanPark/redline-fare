import * as THREE from 'three';
import { MeshLambertNodeMaterial } from 'three/webgpu';
import { normalViewGeometry, positionView, smoothstep } from 'three/tsl';
import { hillside } from './circuit-verge';
import type { CircuitBatches } from './circuit-batches';
import type { Track, Station } from '../shared/circuit/track';
import type { Disposable, Point } from './mesh-batch';
import { NearbyInstances } from './nearby-instances';
import { grove, woodland } from './circuit-grove';
import { relief } from './circuit-relief';
import { treeForm } from './circuit-tree';
import { cuttings } from './circuit-cut';
import { foliageMaps } from './circuit-leaves';

export function offset(p: Station, r: number, h: number, along = 0): Point {
  return [
    p.x + p.rx * r + p.rz * along,
    p.y + h + p.bank * r + p.grade * along,
    p.z + p.rz * r - p.rx * along,
  ];
}

// Nine complete 80 m cells leave 40 m past the daylight fog limit for
// chase offset, body motion and the outer branches of a crown. Never swap
// a live tree's representation when crossing a grid boundary.
export const forestRadius = 9;

export function landscape(
  track: Track,
  scene: THREE.Scene,
  resources: Disposable[],
  batches: CircuitBatches,
  nodes = true,
) {
  const field = relief(track);
  const stands = grove(track, field);
  const side = cuttings(track, field);
  const valley = hillside(field.geometry, resources);
  batches.add(field.geometry);
  batches.add(side);
  const banks = new THREE.Mesh(side, valley.material);
  banks.receiveShadow = true;
  scene.add(banks, valley);
  resources.push(side, field.geometry);
  const maps = foliageMaps();
  resources.push(...Object.values(maps));
  const layers: NearbyInstances[] = [];
  for (const species of woodland) {
    if (!stands[species].length) continue;
    const rock = species === 'scree';
    const map = rock ? null : maps[species === 'hazel' ? 'birch' : species];
    const material = nodes ? new MeshLambertNodeMaterial() : new THREE.MeshLambertMaterial();
    material.setValues({
      map,
      side: rock ? THREE.FrontSide : THREE.DoubleSide,
      alphaTest: rock ? 0.28 : 0.33,
      alphaToCoverage: !rock,
      vertexColors: !rock,
    });
    if (material instanceof MeshLambertNodeMaterial) {
      if (!rock) material.normalNode = normalViewGeometry;
      // Linear fog measures view depth. At the edge of a wide viewport
      // the corner can still be visible after crossing a 720 m boundary.
      material.opacityNode = smoothstep(528, 680, positionView.length()).oneMinus();
    }
    const forest = new NearbyInstances(stands[species], treeForm(species), material, forestRadius);
    forest.mesh.name = species;
    const near = species !== 'beech' && species !== 'fir';
    forest.mesh.castShadow = near;
    forest.mesh.receiveShadow = near;
    scene.add(forest.mesh);
    resources.push(forest);
    layers.push(forest);
  }
  return {
    update(x: number, z: number) {
      for (let i = 0; i < layers.length; i++) layers[i]!.update(x, z);
    },
  };
}
