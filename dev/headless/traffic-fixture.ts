import type { RoadGraph } from '../../src/shared/road-graph';
import { NPC_ARCHETYPES, type TrafficManager } from '../../src/traffic';
import type { NpcArchetype } from '../../src/shared/phase2-types';

// Test-only access to the pool keeps placement commands out of the game API.
export function isolatedTraffic(traffic: TrafficManager, graph: RoadGraph, edgeId: string) {
  const pool = traffic['npcs'];
  for (const n of pool) n.active = false;
  const edge = graph.edges.find((e) => e.id === edgeId);
  if (!edge) throw Error(edgeId);
  const lanes = edge.lanes;
  function place(id: number, kind: NpcArchetype, s: number, speedMs: number, laneIndex = 0) {
    const npc = pool[id]!;
    const lane = lanes[laneIndex]!;
    const spec = NPC_ARCHETYPES[kind];
    Object.assign(npc, {
      active: true,
      archetype: kind,
      edgeIndex: lane.edgeIndex,
      laneIndex,
      targetLaneIndex: laneIndex,
      s,
      speedMs,
      worldX: lane.startX + lane.dirX * s,
      worldZ: lane.startZ + lane.dirZ * s,
      worldY: spec.heightM / 2,
      yawRad: lane.yawRad,
      lengthM: spec.lengthM,
      widthM: spec.widthM,
      heightM: spec.heightM,
      desiredSpeedFactor: 1,
      busStopCooldownSec: 20,
    });
    return npc;
  }
  return { place, lane: lanes[0]! };
}
