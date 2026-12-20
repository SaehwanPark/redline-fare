import * as THREE from 'three';
import type { RoadEdge, RoadGraph } from '../shared/road-graph';
import type { Disposable } from './mesh-batch';
import { NearbyInstances, type Placement } from './nearby-instances';
import { createRoadMaps } from './textures';

export function streets(graph: RoadGraph) {
  return graph.edges.filter((e) => e.oppositeEdgeIndex < 0 || e.index < e.oppositeEdgeIndex);
}

/** Construction-time check for street furniture near diagonal ramps and junctions. */
export function inRoad(edges: readonly RoadEdge[], x: number, z: number, clearance: number) {
  for (const edge of edges) {
    const dx = x - edge.startX,
      dz = z - edge.startZ;
    if (Math.abs(dx * edge.rightX + dz * edge.rightZ) > edge.roadHalfWidthM + clearance) continue;
    const along = dx * edge.dirX + dz * edge.dirZ;
    if (along >= -edge.setbackM - clearance && along <= edge.lengthM + edge.setbackM + clearance)
      return true;
  }
  return false;
}

class RoadDeck {
  readonly vertices: number[] = [];
  private readonly uvs: number[] = [];
  private readonly colors: number[] = [];
  private readonly indices: number[] = [];
  add(edge: RoadEdge) {
    const half = edge.roadHalfWidthM;
    const start = -edge.setbackM - half * 0.7;
    const end = edge.lengthM - start;
    const tint = new THREE.Color(edge.district === 'highway' ? 0xabb5c4 : 0xffffff);
    const i = this.vertices.length / 3;
    for (const d of [start, end]) {
      for (const side of [-1, 1]) {
        const x = edge.startX + edge.dirX * d + edge.rightX * half * side;
        const z = edge.startZ + edge.dirZ * d + edge.rightZ * half * side;
        this.vertices.push(x, 0.01, z);
        // World-space coordinates keep crossing roads aligned regardless of length.
        this.uvs.push(x / 10, z / 10);
        this.colors.push(tint.r, tint.g, tint.b);
      }
    }
    this.indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
  }
  build() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.vertices, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geo.setIndex(this.indices);
    geo.computeVertexNormals();
    return geo;
  }
}

function border(
  edge: RoadEdge,
  edges: readonly RoadEdge[],
  props: Placement[],
  paint: Placement[],
) {
  const length = edge.lengthM;
  const half = edge.roadHalfWidthM;
  const highway = edge.district === 'highway';
  function add(
    target: Placement[],
    along: number,
    lateral: number,
    width: number,
    height: number,
    depth: number,
    y: number,
    color: number,
  ) {
    target.push({
      center: [
        edge.startX + edge.dirX * along + edge.rightX * lateral,
        y,
        edge.startZ + edge.dirZ * along + edge.rightZ * lateral,
      ],
      size: [width, height, depth],
      yaw: edge.yawRad,
      color,
    });
  }

  if (length < 9) return;
  for (const side of [-1, 1]) {
    add(paint, length * 0.5, side * (half - 0.32), 0.105, 1, length - 0.2, 0.018, 0xb9c1bc);
    // A broken-up kerb leaves turn openings where another deck crosses
    // the segment away from a node, particularly on flyover approaches.
    const count = Math.ceil(length / 5);
    const step = length / count;
    const reach = half + 0.55;
    for (let i = 0; i < count; i++) {
      const d = (i + 0.5) * step;
      const x = edge.startX + edge.dirX * d + edge.rightX * reach * side;
      const z = edge.startZ + edge.dirZ * d + edge.rightZ * reach * side;
      if (inRoad(edges, x, z, 0.35)) continue;
      add(
        props,
        d,
        side * (half + 0.174),
        0.34,
        0.164,
        step - 0.022,
        0.082,
        highway ? 0x787c86 : 0xc2bdaf,
      );
      if (highway) {
        add(props, d, side * reach, 0.38, 0.56, step - 0.035, 0.28, 0xb2ac9f);
        add(props, d, side * reach, 0.45, 0.088, step - 0.035, 0.603, 0xe7dfcf);
        if (i % 2 === 0) add(props, d, side * (reach - 0.203), 0.032, 0.105, 0.281, 0.43, 0xffc34f);
      } else {
        add(
          props,
          d,
          side * (half + 1.965),
          3.26,
          0.132,
          step - 0.018,
          0.066,
          i % 3 === 0 ? 0x938d85 : 0x9a948c,
        );
      }
    }
  }
  if (highway || length < 21) return;
  for (const side of [-1, 1]) {
    const count = Math.floor((2 * half - 1.2) / 0.87);
    for (let k = 0; k < count; k++) {
      const lateral = (k - (count - 1) * 0.5) * 0.87;
      add(paint, side < 0 ? -1.155 : length + 1.155, lateral, 0.495, 1, 2.14, 0.019, 0xd7d7cb);
    }
    if (side === 1 || !edge.oneWay) {
      add(
        paint,
        side < 0 ? 0.84 : length - 0.84,
        edge.oneWay ? 0 : side * half * 0.5,
        (edge.oneWay ? 2 : 1) * half - 0.66,
        1,
        0.31,
        0.02,
        0xe4e6db,
      );
    }
  }
}

export function buildRoadway(graph: RoadGraph, group: THREE.Group, disposables: Disposable[]) {
  const deck = new RoadDeck();
  const edges = streets(graph);
  const paint: Placement[] = [],
    props: Placement[] = [];
  for (const e of edges) {
    deck.add(e);
    border(e, edges, props, paint);
  }

  const maps = createRoadMaps();
  const material = new THREE.MeshStandardMaterial({
    ...maps,
    vertexColors: true,
    roughness: 0.95,
    metalness: 0.095,
  });
  const geo = deck.build();
  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  group.add(mesh);
  disposables.push(geo, material, maps.map, maps.roughnessMap);

  const stripes = new NearbyInstances(
    paint,
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ roughness: 0.81 }),
  );
  const paving = new NearbyInstances(
    props,
    new THREE.BoxGeometry(),
    new THREE.MeshStandardMaterial({ roughness: 0.84 }),
  );
  stripes.mesh.receiveShadow = true;
  paving.mesh.receiveShadow = true;
  group.add(stripes.mesh, paving.mesh);
  disposables.push(stripes, paving);
  return [stripes, paving];
}
