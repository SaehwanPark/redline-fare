import type { CitySimulation } from '../../src/core';
import { clamp, yawFromQuat, type RawInputFrame } from '../../src/shared';
import { makeInput } from './scenarios';

export function stageApproach(city: CitySimulation, id: string): void {
  const a = city.roadGraph.anchorById.get(id);
  if (!a) throw Error(id);
  city.sim.teleportToPose(
    a.pos.x - a.dirX * 22,
    a.pos.z - a.dirZ * 22,
    Math.atan2(-a.dirX, -a.dirZ),
  );
}

// Pursue the active route through intersections, then merge toward the curb.
export function drive(city: CitySimulation): RawInputFrame {
  const d = city.dispatch;
  if (d.isAutoStopping()) return makeInput(1, 0, 0, 0, false);
  const a = d.getPhase() === 'to_pickup' ? d.getActivePickupAnchor() : d.getActiveDropoffAnchor();
  if (!a) throw Error(d.getPhase());
  const v = city.getVehicleSnapshot();
  const { x, z } = v.position;
  const yaw = yawFromQuat(v.rotation);
  const route = city.navigation.getRouteEdgeIndices();
  const g = city.roadGraph;
  let tx = a.pos.x,
    tz = a.pos.z;
  const dist = Math.hypot(tx - x, tz - z);
  const onApproach = route.length <= 1;
  let speed = onApproach ? Math.min(14, Math.sqrt(25 + 7 * Math.max(0, dist - 10))) : 14;
  const look = clamp(v.speedMs * 0.95, 8, 15);
  if ((!onApproach || dist > 24) && route.length) {
    const e = g.edges[route[0]!]!;
    const end = g.nodes[e.toNodeIndex]!;
    const left = (end.x - x) * e.dirX + (end.z - z) * e.dirZ;
    const next = g.edges[route[1] ?? -1];
    if (next && e.dirX * next.dirX + e.dirZ * next.dirZ < 0.95) {
      speed = Math.min(speed, Math.sqrt(30 + 7 * Math.max(0, left - 12)));
    }
    const lane = left < look && next ? next : e;
    const s = look - left;
    const start = end;
    tx = start.x + lane.dirX * s + lane.rightX * 0.7;
    tz = start.z + lane.dirZ * s + lane.rightZ * 0.7;
  }
  const dx = tx - x,
    dz = tz - z;
  const error = Math.atan2(
    -dx * Math.cos(yaw) + dz * Math.sin(yaw),
    -dx * Math.sin(yaw) - dz * Math.cos(yaw),
  );
  const steer = clamp(error * 1.8, -1, 1);
  if (Math.abs(error) > 0.38) speed = Math.min(speed, 5.5);
  const u = (speed - v.speedMs) * 0.5 + 0.1;
  return makeInput(clamp(u, 0, 0.85), clamp(-u, 0, 0.9), steer, 0, false);
}
