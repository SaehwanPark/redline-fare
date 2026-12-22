import { leafCoverage } from './foliage';
import { plantBeds } from './root-beds';
import * as THREE from 'three';
import type { RoadGraph } from '../shared/road-graph';
import type { WorldLayout } from '../shared/world-layout';
import { buildLamps } from './light-pools';
import { barkMap, parkSeat, pole, flag, trunk } from './street-fixtures';
import type { Disposable } from './mesh-batch';
import { NearbyInstances, type Placement } from './nearby-instances';
import { streetLayout } from '../shared/street-layout';
import { streetLeaves } from './circuit-leaves';
import { MeshLambertNodeMaterial } from 'three/webgpu';
import { normalViewGeometry, positionView, smoothstep } from 'three/tsl';
import { crown, canopyForm } from './tree-canopy';

export function buildStreetscape(
  graph: RoadGraph,
  layout: WorldLayout,
  group: THREE.Group,
  disposables: Disposable[],
  nodes = true,
) {
  const details = layout.street ?? streetLayout(graph, layout);
  const layers: NearbyInstances[] = [];
  function layer(
    entries: Placement[],
    geo: THREE.BufferGeometry,
    range: number,
    shadow = false,
    material: THREE.Material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.86,
    }),
  ) {
    const objects = new NearbyInstances(entries, geo, material, range, entries === details.lamps);
    objects.mesh.receiveShadow = true;
    objects.mesh.castShadow = shadow;
    group.add(objects.mesh);
    layers.push(objects);
    disposables.push(objects);
  }
  plantBeds(details, group, disposables);
  const neutral = details.trees.map((tree) => ({ ...tree, color: 0xffffff }));
  const bark = barkMap();
  disposables.push(bark);
  layer(
    neutral,
    trunk(),
    4,
    true,
    new THREE.MeshStandardMaterial({ color: 0x796351, map: bark, roughness: 0.94 }),
  );
  const crowns = new Map<ReturnType<typeof canopyForm>, Placement[]>();
  for (const tree of details.trees) {
    const form = canopyForm(tree.district, tree.seed);
    const group = crowns.get(form);
    if (group) group.push(tree);
    else crowns.set(form, [tree]);
  }
  const map = streetLeaves();
  disposables.push(map);
  for (const [form, trees] of crowns) {
    const leaves = nodes ? new MeshLambertNodeMaterial() : new THREE.MeshLambertMaterial();
    leaves.setValues({
      map,
      side: THREE.DoubleSide,
      alphaTest: 0.301,
      vertexColors: true,
    });
    leafCoverage(leaves);
    if (leaves instanceof MeshLambertNodeMaterial) {
      leaves.normalNode = normalViewGeometry;
      leaves.opacityNode = smoothstep(273, 371, positionView.length()).oneMinus();
    }
    layer(trees, crown(form), 5, true, leaves);
  }
  layer(details.benches, parkSeat(), 3, true);
  layer(details.lamps, pole(), 4, true);
  layer(details.flags, flag(), 3, true);
  const lamps = buildLamps(
    details.lamps,
    details.borders.curbs,
    graph.buildings,
    group,
    disposables,
    layout.landmarks,
  );
  layers.push(...lamps.layers);
  return { layers, update: lamps.update };
}
