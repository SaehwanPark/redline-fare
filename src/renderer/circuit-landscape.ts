import * as THREE from 'three';
import { MeshLambertNodeMaterial } from 'three/webgpu';
import {
  normalViewGeometry,
  positionView,
  smoothstep,
  dot,
  attribute,
  cameraPosition,
  positionLocal,
  select,
  vec3,
} from 'three/tsl';
import { hillside } from './circuit-verge';
import type { CircuitBatches } from './circuit-batches';
import type { Track, Station } from '../shared/circuit/track';
import type { Disposable, Point } from './mesh-batch';
import { instanceCellSize } from './nearby-instances';
import { CircuitRegions } from './circuit-regions';
import { grove, woodland } from './circuit-grove';
import { relief } from './circuit-relief';
import { treeForm } from './circuit-tree';
import { cuttings } from './circuit-cut';
import { slateMap } from './circuit-scree';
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
export const canopyFadeEnd = 680,
  rootCullDistance = 696;
export const forestRegions = () =>
  new CircuitRegions(instanceCellSize, forestRadius, 2 * forestRadius + 1, 0.5);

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
  const valley = hillside(field.geometry, stands, resources, nodes);
  batches.surfaces.surface(scene, field.geometry, valley, resources);
  batches.surfaces.surface(scene, side, valley, resources);
  resources.push(side, field.geometry);
  const maps = foliageMaps();
  resources.push(...Object.values(maps));
  const layers = forestRegions();
  for (const species of woodland) {
    if (!stands[species].length) continue;
    const rock = species === 'scree';
    const map = rock ? slateMap() : maps[species === 'hazel' ? 'birch' : species];
    if (rock) resources.push(map);
    const material = nodes ? new MeshLambertNodeMaterial() : new THREE.MeshLambertMaterial();
    material.setValues({
      map,
      side: rock ? THREE.FrontSide : THREE.DoubleSide,
      alphaTest: rock ? 0.28 : 0.33,
      alphaToCoverage: !rock,
      vertexColors: true,
    });
    if (material instanceof MeshLambertNodeMaterial) {
      if (!rock) material.normalNode = normalViewGeometry;
      // Linear fog measures view depth. At the edge of a wide viewport
      // the corner can still be visible after crossing a 720 m boundary.
      material.opacityNode = smoothstep(528, canopyFadeEnd, positionView.length()).oneMinus();
      // Never submit off-range cutouts to rasterisation. Every vertex of
      // an instance uses the same root, so no triangle can stretch from
      // the horizon into a nearer cell. The widest crown fits within 15 m.
      const root = attribute('groundPoint', 'vec2');
      const range = root.sub(cameraPosition.xz);
      material.positionNode = select(
        dot(range, range).greaterThan(rootCullDistance * rootCullDistance),
        vec3(root.x, 0, root.y),
        positionLocal,
      );
    }
    layers.plants(scene, species, stands[species], treeForm(species), material, resources);
  }
  return layers;
}
