import * as THREE from 'three';
import type { RoadEdge, RoadGraph } from '../shared/road-graph';
import { streetRanges, type StreetRange } from './street-range';
import { streetSignTexture } from './textures';

interface Signal {
  readonly edge: RoadEdge;
  readonly transform: THREE.Matrix4;
}

function crossing(graph: RoadGraph, from: RoadEdge) {
  const node = graph.nodes[from.toNodeIndex]!;
  let label = node.label;
  let score = 1;
  for (const index of node.outgoingEdgeIndices) {
    const other = graph.edges[index]!;
    if (other.streetName === from.streetName) continue;
    const alignment = Math.abs(other.dirX * from.dirX + other.dirZ * from.dirZ);
    if (alignment < score) {
      score = alignment;
      label = other.streetName;
    }
  }
  return (label || from.streetName)
    .replace(/ \(.+\)$/, '')
    .replace('Benjamin Franklin', 'Ben Franklin');
}

/** Static vertices share one texture. Only the indices for visible poles change. */
export class StreetNames {
  private readonly mesh;
  private readonly indices: THREE.BufferAttribute;
  constructor(
    graph: RoadGraph,
    signals: readonly Signal[],
    group: THREE.Group,
    range: StreetRange,
  ) {
    const streets = signals.map(({ edge }) => crossing(graph, edge));
    const names = [...new Set(streets)];
    const texture = streetSignTexture(names.map((name) => [name, '#00634d']));
    const positions: number[] = [],
      uvs: number[] = [];
    const vertex = new THREE.Vector3();
    for (const [i, signal] of signals.entries()) {
      const row = names.indexOf(streets[i]!);
      for (const [u, v] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ] as const) {
        vertex.set(-1.87 + u * 1.577, 5.821 + v * 0.333, 0.078).applyMatrix4(signal.transform);
        positions.push(vertex.x, vertex.y, vertex.z);
        uvs.push(0.5 + u * 0.497, 1 - (row + 0.5 - v * 0.466) / names.length);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    this.indices = new THREE.BufferAttribute(new Uint32Array(signals.length * 6), 1).setUsage(
      THREE.DynamicDrawUsage,
    );
    geo.setIndex(this.indices);
    geo.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(geo, range.light(streetRanges.signal, { map: texture }));
    this.mesh.frustumCulled = false;
    group.add(this.mesh);
  }
  show(i: number, visible: number) {
    const v = i * 4;
    this.indices.setX(visible * 6, v);
    this.indices.setX(visible * 6 + 1, v + 1);
    this.indices.setX(visible * 6 + 2, v + 2);
    this.indices.setX(visible * 6 + 3, v);
    this.indices.setX(visible * 6 + 4, v + 2);
    this.indices.setX(visible * 6 + 5, v + 3);
  }
  draw(count: number) {
    this.indices.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, count * 6);
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.map?.dispose();
    this.mesh.material.dispose();
  }
}
