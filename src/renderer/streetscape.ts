import * as THREE from 'three';
import type { RoadGraph } from '../shared/road-graph';
import type { WorldLayout } from '../shared/world-layout';
import { buildLamps } from './light-pools';
import { MeshBatch, type Disposable } from './mesh-batch';
import { NearbyInstances, type Placement } from './nearby-instances';
import { fixture, streetLayout } from '../shared/street-layout';

function crown() {
  const leaves = new MeshBatch();
  const colors = [0x9fafa6, 0xe3eee7, 0xd3e1d4, 0xc3d0b8, 0xe6e1d3, 0xfff8dc, 0xfffef2];
  for (let i = 0; i < 7; i++) {
    const theta = i * 2.4;
    const size = 1.816 + 0.262 * Math.cos(i * 3.642);
    const distance = i === 6 ? 0 : 1.258;
    const geo = new THREE.IcosahedronGeometry(size, 0);
    geo
      .scale(1, 0.94 + 0.181 * i, 1)
      .rotateY(theta)
      .translate(Math.sin(theta) * distance, 5.047 + 0.51 * i, Math.cos(theta) * distance);
    leaves.add(geo, colors[i]!);
  }
  return leaves.build();
}
function trunk() {
  const wood = new MeshBatch();
  wood.add(
    new THREE.CylinderGeometry(0.126, fixture.treeRadius, fixture.treeHeight, 7).translate(
      0,
      2.769,
      0,
    ),
    0x644336,
  );
  for (let i = 0; i < 3; i++) {
    wood.add(
      new THREE.CylinderGeometry(0.069, 0.123, 2.982, 5)
        .rotateZ(0.535)
        .translate(-0.728, 4.246 + i * 0.287, 0)
        .rotateY(i * 2.33),
      0x674b39,
    );
  }
  wood.add(new THREE.CylinderGeometry(0.983, 0.988, 0.178, 12).translate(0, 0.094, 0), 0x443b38);
  return wood.build();
}
function parkSeat() {
  const seat = new MeshBatch();
  const black = 0x27313a;
  for (const s of [-1, 1]) {
    seat.box(black, [0.092, 0.479, 0.717], [0.075, 0.238, s * 0.8]);
    seat.box(black, [0.092, 0.613, 0.061], [0.395, 0.661, s * 0.8]);
  }
  for (let i = -1; i < 2; i++) {
    seat.box(0x935633, [0.18, 0.081, fixture.benchLength], [i * 0.207, 0.462, 0]);
    seat.box(0xa86b3b, [0.088, 0.11, fixture.benchLength], [0.344, 0.809 + 0.139 * i, 0]);
  }
  return seat.build();
}

function pole() {
  const solid = new MeshBatch();
  const dark = 0x233042;
  solid.box(dark, [0.141, 7.632, 0.141], [0, 3.816, 0]);
  solid.box(0x364354, [fixture.poleWidth, fixture.poleHeight, fixture.poleWidth], [0, 0.465, 0]);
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
  function layer(entries: Placement[], geo: THREE.BufferGeometry, range: number, shadow = false) {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 });
    const objects = new NearbyInstances(entries, geo, material, range);
    objects.mesh.receiveShadow = true;
    objects.mesh.castShadow = shadow;
    group.add(objects.mesh);
    layers.push(objects);
    disposables.push(objects);
  }
  const neutral = details.trees.map((tree) => ({ ...tree, color: 0xffffff }));
  layer(neutral, trunk(), 4);
  layer(details.trees, crown(), 4, true);
  layer(details.benches, parkSeat(), 2);
  layer(details.lamps, pole(), 4);
  layer(details.flags, flag(), 3);
  const lamps = buildLamps(details.lamps, group, disposables);
  layers.push(...lamps.layers);
  return { layers, update: lamps.update };
}
