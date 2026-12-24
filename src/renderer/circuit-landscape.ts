import { harunaRoadside } from './haruna-roadside';
import { opaqueCoverage } from './foliage';
import type { CircuitReflection } from './circuit-reflection';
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
import { terrainPlanes } from './circuit-planes';
import { hillside } from './circuit-verge';
import type { CircuitBatches } from './circuit-batches';
import type { Track } from '../shared/circuit/track';
import type { Disposable } from './mesh-batch';
import { instanceCellSize } from './nearby-instances';
import { CircuitRegions } from './circuit-regions';
import { grove, woodland } from './circuit-grove';
import { relief } from './circuit-relief';
import { treeForm } from './circuit-tree';
import { cuttings } from './circuit-cut';
import { slateMap } from './circuit-scree';
import { foliageMaps } from './circuit-leaves';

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
  skyline?: CircuitReflection,
  corner: 0 | 2 = 0,
) {
  const field = relief(track);
  if (track.id === 'haruna')
    batches.roadside = harunaRoadside(track, field, scene, batches, resources);
  const stands = grove(track, field);
  skyline?.canopy(stands);
  const side = cuttings(track, field);
  const valley = hillside(field.geometry, stands, resources, nodes);
  for (const source of [field.geometry, side]) {
    const ground = nodes ? terrainPlanes(source, corner) : source;
    batches.surfaces.surface(scene, ground, valley, resources);
    resources.push(ground);
  }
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
      vertexColors: true,
    });
    if (!rock) opaqueCoverage(material);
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
