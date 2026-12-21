import * as THREE from 'three';
import type { RoadGraph } from '../shared/road-graph';
import type { WorldLayout } from '../shared/world-layout';
import { buildLamps } from './light-pools';
import { MeshBatch, type Disposable } from './mesh-batch';
import { NearbyInstances, type Placement } from './nearby-instances';
import { fixture, streetLayout } from '../shared/street-layout';
import { leafTexture, leafSprays } from './foliage';
import { crown, canopyForm } from './tree-canopy';

function trunk() {
  const wood = new MeshBatch();
  wood.add(
    new THREE.CylinderGeometry(
      fixture.treeRadius,
      fixture.treeRadius,
      fixture.treeHeight,
      16,
    ).translate(0, 2.769, 0),
    0x644336,
  );
  for (let i = 0; i < 3; i++) {
    wood.add(
      new THREE.CylinderGeometry(0.069, 0.123, 2.982, 5, 1, true)
        .rotateZ(0.535)
        .translate(-0.728, 4.246 + i * 0.287, 0)
        .rotateY(i * 2.33),
      0x674b39,
    );
  }
  wood.add(new THREE.CylinderGeometry(0.983, 0.988, 0.142, 10).translate(0, 0.081, 0), 0x443b38);
  return wood.build();
}
function parkSeat() {
  const seat = new MeshBatch();
  const black = 0x27313a;
  for (const s of [-1, 1]) {
    seat.box(black, [0.092, 0.479, 0.36], [0.075, 0.24, s * 0.81]);
    seat.box(black, [0.092, 0.613, 0.061], [0.314, 0.661, s * 0.8]);
  }
  for (let i = -1; i < 2; i++) {
    seat.box(0x935633, [0.224, 0.081, fixture.benchLength], [i * 0.248, 0.462, 0]);
    seat.box(
      0xa86b3b,
      [0.088, 0.11, fixture.benchLength],
      [0.316, fixture.benchHeight - 0.194 - 0.127 + 0.139 * i, 0],
    );
  }
  return seat.build();
}

function pole() {
  const solid = new MeshBatch();
  const dark = 0x233042;
  solid.box(dark, [fixture.lampShaft, 7.632, fixture.lampShaft], [0, 3.816, 0]);
  solid.box(
    0x364354,
    [fixture.poleWidth, fixture.poleHeight, fixture.poleWidth],
    [0, fixture.poleHeight / 2, 0],
  );
  solid.box(dark, [3.384, 0.101, 0.138], [-1.601, 7.585, 0]);
  solid.box(dark, [0.165, 0.37, 0.165], [0, 7.685, 0]);
  solid.box(dark, [0.997, 0.209, 0.591], [-3.27, 7.511, 0]);
  solid.add(
    new THREE.BoxGeometry(1.896, 0.082, 0.095).rotateZ(-0.446).translate(-0.812, 7.151, 0),
    dark,
  );
  return solid.build();
}

function flag() {
  const banner = new MeshBatch();
  banner.box(0xffffff, [1.138, 2.108, 0.058], [0.724, 5.682, 0]);
  banner.box(0x5f6066, [1.496, 0.061, 0.086], [0.764, 6.77, 0]);
  banner.box(0x596366, [1.496, 0.058, 0.086], [0.764, 4.628, 0]);
  // Two-sided silhouette of the clock tower, tinted by the district colour.
  const ink = 0x51556a;
  banner.box(ink, [0.95, 0.313, 0.064], [0.724, 5.079, 0]);
  banner.box(ink, [0.355, 0.95, 0.064], [0.724, 5.55, 0]);
  banner.box(ink, [0.452, 0.064, 0.065], [0.724, 6.055, 0]);
  banner.box(ink, [0.154, 0.22, 0.064], [0.724, 6.155, 0]);
  banner.box(ink, [0.047, 0.313, 0.064], [0.724, 6.336, 0]);
  banner.add(
    new THREE.CylinderGeometry(0.126, 0.126, 0.074, 12)
      .rotateX(Math.PI / 2)
      .translate(0.724, 5.823, 0),
    0xffffff,
  );
  return banner.build();
}

export function buildStreetscape(
  graph: RoadGraph,
  layout: WorldLayout,
  group: THREE.Group,
  disposables: Disposable[],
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
  const neutral = details.trees.map((tree) => ({ ...tree, color: 0xffffff }));
  layer(neutral, trunk(), 4);
  const crowns = new Map<ReturnType<typeof canopyForm>, Placement[]>();
  for (const tree of details.trees) {
    const form = canopyForm(tree.district, tree.seed);
    const group = crowns.get(form);
    if (group) group.push(tree);
    else crowns.set(form, [tree]);
  }
  const map = leafTexture();
  disposables.push(map);
  for (const [form, trees] of crowns) {
    const core = crown(form);
    layer(trees, core, 4, true);
    layer(
      trees,
      leafSprays(core),
      2,
      false,
      new THREE.MeshLambertMaterial({
        alphaMap: map,
        side: THREE.DoubleSide,
        alphaTest: 0.42,
        alphaToCoverage: true,
        vertexColors: true,
      }),
    );
  }
  layer(details.benches, parkSeat(), 2);
  layer(details.lamps, pole(), 4);
  layer(details.flags, flag(), 3);
  const lamps = buildLamps(
    details.lamps,
    details.borders.curbs,
    graph.buildings,
    group,
    disposables,
  );
  layers.push(...lamps.layers);
  return { layers, update: lamps.update };
}
