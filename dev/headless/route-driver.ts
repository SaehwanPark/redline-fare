import type { CitySimulation } from '../../src/core';
import {
  clamp,
  yawFromQuat,
  type RawInputFrame,
  type RoadEdge,
  type RoadNode,
} from '../../src/shared';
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

// At a junction with several exits, yield if a moving vehicle will still be
// crossing our lane when we reach the intersection. Ignore receding traffic.
function junctionSetback(
  city: CitySimulation,
  edge: RoadEdge,
  end: RoadNode,
  next: RoadEdge,
  left: number,
  waiting: boolean,
): number {
  const v = city.getVehicleSnapshot();
  let setback = 0;
  const timeToEntry = (left - 8) / Math.max(5, v.speedMs);
  for (let i = 0; i < city.traffic.npcCapacity; i++) {
    const npc = city.traffic.readNpcMotion(i);
    if (!npc) continue;
    const dx = end.x - npc.worldX,
      dz = end.z - npc.worldZ;
    const distanceSq = dx * dx + dz * dz;
    if (distanceSq > 40 * 40) continue;
    const fx = -Math.sin(npc.yawRad),
      fz = -Math.cos(npc.yawRad);
    // Wait for the back corner of an emerging car too. Its centre can
    // leave our lane before it has finished the turn.
    if (!waiting && distanceSq < 12 ** 2) {
      const f = fx * edge.dirX + fz * edge.dirZ;
      const side = Math.abs(dx * edge.rightX + dz * edge.rightZ + 0.7);
      const width =
        city.sim.getPreset().halfWidthM +
        (npc.widthM / 2) * Math.abs(f) +
        (npc.lengthM / 2) * Math.sqrt(Math.max(0, 1 - f * f));
      // The body may still be stationary on our side of a slip road.
      // Allow room behind the car for another vehicle to complete its turn.
      if (f < -0.2 && side < width + 0.5) {
        setback = Math.max(setback, 11, dx * edge.dirX + dz * edge.dirZ + 14);
      }
    }
    if (npc.speedMs < 2) continue;
    // A turning bus can align with our road while its tail still sweeps
    // through the junction. Wait for the body to clear before pulling away.
    if (npc.lengthM > 6 && v.speedMs < 2 && distanceSq < (npc.lengthM / 2 + 1.5) ** 2)
      setback = Math.max(setback, 11);
    if (Math.abs(fx * edge.dirX + fz * edge.dirZ) > 0.75) continue;
    const along = dx * fx + dz * fz;
    if (Math.abs(dx * fz - dz * fx) > 7 || along < -2 || along > 2.3 * npc.speedMs + 3) continue;
    if (!waiting) {
      if ((along + 4) / npc.speedMs >= timeToEntry) setback = Math.max(setback, 11);
      continue;
    }
    // From rest, project a 4 m/s² launch along our route and constant
    // cross-traffic velocity. Keep a car length between the two centers.
    for (let t = 0.25; t <= 3; t += 0.25) {
      const ahead = t * (v.speedMs + 2 * t) - left;
      const lane = ahead < 0 ? edge : next;
      const x = dx + ahead * lane.dirX + lane.rightX * 0.7 - fx * t * npc.speedMs;
      const z = dz + ahead * lane.dirZ + lane.rightZ * 0.7 - fz * t * npc.speedMs;
      if (x * x + z * z < 4.5 ** 2) return 11;
    }
  }
  return setback;
}

// A tight turn crosses both a faster passing lane and the mouth of the
// outgoing street. Give an overtaker or an emerging car time to clear.
function turnBlocked(
  city: CitySimulation,
  e: RoadEdge,
  end: RoadNode,
  next: RoadEdge,
  left: number,
  sharp: boolean,
) {
  const v = city.getVehicleSnapshot();
  const side = Math.sign(next.dirX * e.rightX + next.dirZ * e.rightZ);
  for (let i = 0; i < city.traffic.npcCapacity; i++) {
    const car = city.traffic.readNpcMotion(i);
    if (!car) continue;
    const dx = car.worldX - end.x,
      dz = car.worldZ - end.z;
    if (dx * dx + dz * dz > 45 ** 2) continue;
    const fx = -Math.sin(car.yawRad),
      fz = -Math.cos(car.yawRad);
    const distance = -dx * e.dirX - dz * e.dirZ;
    const across = side * (dx * e.rightX + dz * e.rightZ - 0.7);
    if (
      across > 1.5 &&
      across < 2 * e.laneWidthM &&
      fx * e.dirX + fz * e.dirZ > 0.8 &&
      distance > -car.lengthM &&
      car.speedMs > (sharp ? v.speedMs + 1 : Math.max(2, v.speedMs - 3)) &&
      distance / car.speedMs < left / Math.max(5, v.speedMs) + 1.3
    )
      return true;
    if (
      sharp &&
      fx * next.dirX + fz * next.dirZ < -0.7 &&
      dx * dx + dz * dz < 15 ** 2 &&
      Math.abs(dx * next.rightX + dz * next.rightZ) < 5 &&
      dx * next.dirX + dz * next.dirZ > 0
    )
      return true;
  }
  return false;
}

export function drive(city: CitySimulation): RawInputFrame {
  return followRoute(city, false);
}

export function driveInTraffic(city: CitySimulation): RawInputFrame {
  return followRoute(city, true);
}

// Pursue the active route through intersections, then merge toward the curb.
function followRoute(
  city: CitySimulation,
  yieldToCrossTraffic: boolean,
  waiting = false,
  rejoining = false,
): RawInputFrame {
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
  // Returning from a verge, aim closer to the lane before looking down it.
  const look = rejoining ? clamp(v.speedMs * 0.5, 4, 8) : clamp(v.speedMs * 0.95, 8, 15);
  if ((!onApproach || dist > 24) && route.length) {
    const e = g.edges[route[0]!]!;
    const end = g.nodes[e.toNodeIndex]!;
    const left = (end.x - x) * e.dirX + (end.z - z) * e.dirZ;
    const next = g.edges[route[1] ?? -1];
    const alignment = next ? e.dirX * next.dirX + e.dirZ * next.dirZ : 1;
    const crossesLane = yieldToCrossTraffic && e.laneCount > 1 && alignment < 0.2;
    const sharp = crossesLane && alignment < -0.2;
    if (
      yieldToCrossTraffic &&
      next &&
      left >= 6 &&
      left <= 29 &&
      end.incomingEdgeIndices.length >= 3
    ) {
      // Brake toward the near edge. Once committed, keep clearing the junction.
      const setback = junctionSetback(city, e, end, next, left, waiting);
      if (setback) speed = Math.min(speed, Math.sqrt(10 * Math.max(0, left - setback)));
    }
    if (next && alignment < 0.95) {
      speed = Math.min(speed, Math.sqrt(30 + 7 * Math.max(0, left - 12)));
      if (
        crossesLane &&
        !waiting &&
        left > 7 &&
        left < 28 &&
        turnBlocked(city, e, end, next, left, sharp)
      ) {
        speed = Math.min(speed, Math.sqrt(10 * Math.max(0, left - 14)));
      }
      // At a narrow two-way bend the opposing vehicle has to turn onto our
      // approach. Give long vehicles space to swing wide, even while braking.
      // A through junction has other exits, so heading alone cannot tell us this.
      if (
        left > 4 &&
        left < 19 &&
        end.outgoingEdgeIndices.length === 2 &&
        end.incomingEdgeIndices.length === 2 &&
        end.outgoingEdgeIndices.some((i) => g.edges[i]!.toNodeIndex === e.fromNodeIndex) &&
        end.incomingEdgeIndices.some((i) => g.edges[i]!.fromNodeIndex === next.toNodeIndex)
      ) {
        for (let i = 0; i < city.traffic.npcCapacity; i++) {
          const npc = city.traffic.readNpcMotion(i);
          if (!npc || npc.speedMs < 1.5) continue;
          const dx = end.x - npc.worldX,
            dz = end.z - npc.worldZ;
          if (dx * dx + dz * dz > Math.min(20, 3 + npc.speedMs * 2) ** 2) continue;
          const fx = -Math.sin(npc.yawRad),
            fz = -Math.cos(npc.yawRad);
          if (Math.abs(fx * e.dirX + fz * e.dirZ) > 0.85) continue;
          const along = dx * fx + dz * fz;
          if (along > 0 && Math.abs(dx * fz - dz * fx) < 4) {
            speed = Math.min(speed, Math.sqrt(10 * Math.max(0, left - 11)));
            break;
          }
        }
      }
    }
    // On a turn past 90 degrees, start the arc before the nose
    // reaches the opposing lane of the narrower road.
    const aim = sharp ? Math.max(look, 15) : look;
    const lane = left < aim && next ? next : e;
    const s = aim - left;
    const start = end;
    tx = start.x + lane.dirX * s + lane.rightX * 0.7;
    tz = start.z + lane.dirZ * s + lane.rightZ * 0.7;
    // Follow moving vehicles through turns before trying to pass a stopped
    // car. Its nose or tail may still cross our path after the centre clears.
    if (yieldToCrossTraffic && !waiting) {
      let nearest = Infinity,
        offset = 0;
      for (let i = 0; i < city.traffic.npcCapacity; i++) {
        const car = city.traffic.readNpcMotion(i);
        if (!car) continue;
        const long = car.lengthM > 6;
        const wreck = car.physicsMode === 'dynamic';
        const moving = car.speedMs > 1.5;
        if (!long && !wreck && !moving && lane.laneCount < 2) continue;
        const along = (car.worldX - x) * lane.dirX + (car.worldZ - z) * lane.dirZ;
        if (along < 0 || along > look + (long ? 14 : 8) || along >= nearest) continue;
        const side = (car.worldX - tx) * lane.rightX + (car.worldZ - tz) * lane.rightZ;
        const preset = city.sim.getPreset();
        let clearance = car.widthM / 2 + preset.halfWidthM + 0.6;
        if (long || wreck || moving) {
          const alignment = -Math.sin(car.yawRad) * lane.dirX - Math.cos(car.yawRad) * lane.dirZ;
          if (!wreck && Math.abs(alignment) < 0.7) {
            // Wait before the near edge of a slow crossing bus. Once beside
            // it keep clearing the crossing, even if the bus has stopped.
            if (
              long &&
              car.speedMs < 5 &&
              along > preset.halfLengthM + car.widthM * 0.5 + 0.6 &&
              Math.abs(side) < car.lengthM * 0.5 + preset.halfWidthM
            ) {
              speed = Math.min(speed, Math.sqrt(10 * Math.max(0, along - 7)));
            }
            continue;
          }
          // Project the whole vehicle onto our lane, including broadside wrecks.
          clearance =
            0.5 *
              (car.lengthM * Math.sqrt(Math.max(0, 1 - alignment ** 2)) +
                car.widthM * Math.abs(alignment)) +
            preset.halfWidthM +
            0.6;
          if (Math.abs(side) >= clearance) continue;
          const gap = along - car.lengthM / 2 - preset.halfLengthM;
          if (alignment > 0 && moving) {
            // Allow 0.4 s for any lead car to slow down before a turn.
            // Reopen a four-metre gap when its tail swings across our lane.
            const margin = gap - 4 - v.speedMs * 0.4;
            const closing = margin < 0 ? margin : Math.sqrt(7 * margin);
            speed = Math.min(speed, Math.max(0, car.speedMs * alignment + closing));
            continue;
          }
          if (moving) continue;
          speed = Math.min(speed, 5 + Math.sqrt(6 * Math.max(0, gap - 8)));
        }
        if (Math.abs(side) >= clearance) continue;
        let shift = side >= 0 ? side - clearance : side + clearance;
        const limit = lane.roadHalfWidthM - 1.3;
        if (long || wreck) shift = clamp(shift + 0.7, -limit, limit) - 0.7;
        else if (Math.abs(shift + 0.7) > limit) continue;
        nearest = along;
        offset = shift;
      }
      tx += lane.rightX * offset;
      tz += lane.rightZ * offset;
    }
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

// Ordinary driving inputs only. If accelerating against an obstacle, make one
// reversing attempt. Never restart the independent 10-second stationary timer.
export function makePilot(reversals: number[]) {
  let waiting = 0;
  let blocked = 0;
  let reverseUntil = -1;
  let reverseSteer = 0;
  let rejoinLane = false;
  let cooldownUntil = 0;
  return (city: CitySimulation) => {
    const v = city.getVehicleSnapshot();
    const u = followRoute(
      city,
      true,
      waiting >= 4 * 120,
      rejoinLane && reverseUntil >= 0 && v.tick >= reverseUntil && v.tick < reverseUntil + 3 * 120,
    );
    if (city.dispatch.isAutoStopping()) {
      waiting = 0;
      blocked = 0;
      reverseUntil = -1;
      return u;
    }
    // Re-evaluate the gap after a sustained wait. Ordinary short stops
    // keep a conservative margin for buses and following traffic.
    waiting = v.speedMs > 2 ? 0 : v.speedMs < 0.5 && u.throttle < 0.2 ? waiting + 1 : waiting;
    // After three seconds pushing against a vehicle, a new crossing queue
    // can suppress throttle even while the bumper remains pinned.
    blocked =
      v.speedMs < 0.4 && (u.throttle > 0.6 || blocked >= 3 * 120) && v.tick >= cooldownUntil
        ? blocked + 1
        : 0;
    if (blocked >= 6 * 120) {
      // If the car points within 60 degrees of the road, use the nearer
      // lane target when pulling forward again to clear the verge.
      const edge = city.roadGraph.edges[city.navigation.getCurrentEdgeIndex()];
      const yaw = yawFromQuat(v.rotation);
      rejoinLane = !!edge && -Math.sin(yaw) * edge.dirX - Math.cos(yaw) * edge.dirZ > 0.5;
      // Pick one escape direction. Re-aiming at the forward lane while
      // backing alternates the lock and leaves the nose against the obstacle.
      reverseSteer = -Math.sign(u.steer) * 0.7;
      reversals.push(v.tick);
      reverseUntil = v.tick + 160;
      cooldownUntil = v.tick + 30 * 120;
      blocked = 0;
    }
    // End the manoeuvre early on quicker cars to avoid backing across the next lane.
    if (v.tick < reverseUntil && v.forwardSpeedMs < -4) reverseUntil = v.tick;
    if (v.tick < reverseUntil) {
      u.throttle = 0;
      u.brake = 0.7;
      u.steer = reverseSteer;
    } else if (v.forwardSpeedMs < 0 && u.brake > 0) {
      // After a rearward impact the brake pedal can select reverse.
      // Apply the forward pedal to stop backing up and regain the lane.
      u.brake = 0;
      u.throttle = 0.85;
    }
    return u;
  };
}
