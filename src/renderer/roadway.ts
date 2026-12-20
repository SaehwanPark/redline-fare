import { streetBorder, streets } from '../shared/street-border';
import * as THREE from 'three';
import type { RoadEdge, RoadGraph } from '../shared/road-graph';
import type { Disposable } from './mesh-batch';
import { NearbyInstances } from './nearby-instances';
import { createRoadMaps } from './textures';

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

export function buildRoadway(
  graph: RoadGraph,
  group: THREE.Group,
  disposables: Disposable[],
  borders = streetBorder(graph),
) {
  const deck = new RoadDeck();
  const { paint, props } = borders;
  for (const e of streets(graph)) deck.add(e);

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
