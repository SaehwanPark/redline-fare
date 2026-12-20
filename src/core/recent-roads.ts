import { computeAnchorRoute, findRouteAStar } from '../navigation';
import { clamp } from '../shared/math';
import type { RoadEdge, RoadGraph } from '../shared/road-graph';

function progress(edge: RoadEdge, x: number, z: number) {
  return clamp(
    ((x - edge.startX) * edge.dirX + (z - edge.startZ) * edge.dirZ) / edge.lengthM,
    0,
    1,
  );
}

/** Session-only distance history, indexed by directed edge and longitudinal bin.
 * Age advances on settlement, never on an offer, decline or automatic stop. */
export class RecentRoads {
  private readonly offsets: Uint32Array;
  private readonly visits: Uint32Array;
  private ride = 1;
  constructor(private readonly graph: RoadGraph) {
    this.offsets = new Uint32Array(graph.edges.length + 1);
    let size = 0;
    for (const e of graph.edges) {
      size += Math.max(1, Math.ceil(e.lengthM / 5));
      this.offsets[e.index + 1] = size;
    }
    this.visits = new Uint32Array(size);
  }
  reset() {
    this.ride = 1;
    this.visits.fill(0);
  }
  settle() {
    this.ride++;
  }
  mark(index: number, x: number, z: number) {
    const e = this.graph.edges[index];
    if (!e) return;
    const start = this.offsets[index]!,
      end = this.offsets[index + 1]!;
    this.visits[Math.min(end - 1, start + Math.floor(progress(e, x, z) * (end - start)))] =
      this.ride;
  }
  overlap(edges: readonly number[], startFrac: number, endFrac: number) {
    let distance = 0,
      repeated = 0;
    for (let i = 0; i < edges.length; i++) {
      const index = edges[i]!,
        e = this.graph.edges[index]!;
      const offset = this.offsets[index]!,
        bins = this.offsets[index + 1]! - offset;
      const start = i === 0 ? startFrac * bins : 0;
      const end = i === edges.length - 1 ? endFrac * bins : bins;
      if (end <= start) continue;
      const metres = e.lengthM / bins;
      distance += (end - start) * metres;
      for (let j = Math.floor(start); j < end; j++) {
        const visit = this.visits[offset + j]!;
        if (visit > 0 && this.ride - visit <= 3)
          repeated += (Math.min(j + 1, end) - Math.max(j, start)) * metres;
      }
    }
    return distance > 0 ? repeated / distance : 0;
  }

  estimate(
    from: string,
    to: string,
    current: number,
    x: number,
    z: number,
    edgeWeights: Float32Array,
  ) {
    const route = computeAnchorRoute(this.graph, from, to, edgeWeights);
    if (!route) return null;
    if (this.ride === 1) return route.totalDistanceM;
    const pickup = this.graph.anchorById.get(from)!,
      dropoff = this.graph.anchorById.get(to)!;
    const edge = this.graph.edges[current];
    if (!edge) return route.totalDistanceM;
    const start = progress(edge, x, z);
    const approach = findRouteAStar(this.graph, current, pickup.edgeIndex, {
      startProgressFrac: start,
      goalProgressFrac: pickup.tAlongEdge,
      includeStartEdge: true,
      edgeWeights,
    });
    if (!approach) return null;
    const empty = this.overlap(approach.edgeIndices, start, pickup.tAlongEdge);
    const occupied = this.overlap(route.edgeIndices, pickup.tAlongEdge, dropoff.tAlongEdge);
    // A repeated leg is less attractive but remains eligible on sparse networks.
    return { distance: route.totalDistanceM, weight: Math.exp(-4 * (empty + occupied)) };
  }
}
