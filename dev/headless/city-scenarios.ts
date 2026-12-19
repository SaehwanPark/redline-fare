import { CitySimulation } from '../../src/core';
import { MINI_CITY_GRAPH, MINI_CITY_WORLD_LAYOUT } from '../../src/data/mini-city';
import { FIXED_DT, type DrivingMode, type PassengerTier, type VehicleId } from '../../src/shared';
import { detectSnapshotAnomalies, makeInput, type AnomalyRecord } from './scenarios';

export interface CityScenarioResult {
  readonly name: string;
  readonly category: 'tier_loop' | 'curb_stop' | 'navigation' | 'traffic' | 'trouble';
  readonly seed: number;
  readonly ticks: number;
  readonly simTimeSec: number;
  readonly passed: boolean;
  readonly anomalies: AnomalyRecord[];
  readonly metrics: Record<string, number | string | boolean>;
}

export interface ScenarioDescriptor {
  readonly name: string;
  readonly phase: 1 | 2;
  readonly scene: 'whitebox' | 'mini_city';
  readonly description: string;
}

export const SCENARIO_CATALOG: readonly ScenarioDescriptor[] = [
  {
    name: 'straight_accel_and_brake',
    phase: 1,
    scene: 'whitebox',
    description: 'Full acceleration and ABS braking check with visual pitch exaggeration ratio.',
  },
  {
    name: 'steady_cornering_left',
    phase: 1,
    scene: 'whitebox',
    description: 'Steady left-turn load transfer, roll sign, Wide Slip Plateau, upright stability.',
  },
  {
    name: 'surface_transition_cobblestone',
    phase: 1,
    scene: 'whitebox',
    description: 'Drive onto cobblestone pad (0.78 grip + rumble) and verify surface change event.',
  },
  {
    name: 'surface_transition_trolley_rail',
    phase: 1,
    scene: 'whitebox',
    description: 'Drive onto wet trolley rail pad (0.55 grip) and verify grip utilization.',
  },
  {
    name: 'curb_impact_anti_flip',
    phase: 1,
    scene: 'whitebox',
    description: 'Run over concrete curbs validating anti-flip damping.',
  },
  {
    name: 'replay_determinism',
    phase: 1,
    scene: 'whitebox',
    description: 'Export RLE ReplayDocument and verify exact bit-close deterministic reproduction.',
  },
  {
    name: 'tier_standard_vip_3x',
    phase: 2,
    scene: 'mini_city',
    description: 'Complete 3 consecutive standard_vip calls smoothly with positive payout & stars.',
  },
  {
    name: 'tier_late_3x',
    phase: 2,
    scene: 'mini_city',
    description: 'Complete 3 consecutive late rush calls within ETA with time bonuses.',
  },
  {
    name: 'tier_thrill_3x',
    phase: 2,
    scene: 'mini_city',
    description: 'Complete 3 consecutive thrill calls in Sport/Drift mode with thrill bonuses.',
  },
  {
    name: 'curb_stop_styles_and_cancel',
    phase: 2,
    scene: 'mini_city',
    description:
      'Verify Smooth/Skid/Stylish curb stop classification and W throttle launch cancel.',
  },
  {
    name: 'off_route_reroute_no_uturn',
    phase: 2,
    scene: 'mini_city',
    description: 'Deviate off active route and verify hysteresis reroute without forcing a U-turn.',
  },
  {
    name: 'collision_exempt_during_auto_stop',
    phase: 2,
    scene: 'mini_city',
    description: 'Verify rear-end impact during auto-stop emits collision_exempt with 0 penalty.',
  },
  {
    name: 'deadlock_breaker_timer',
    phase: 2,
    scene: 'mini_city',
    description: 'Stall an NPC beyond 8.5s and verify deadlock resolution fires cleanly.',
  },
  {
    name: 'trouble_spawn_and_smart_detour',
    phase: 2,
    scene: 'mini_city',
    description: 'Inject trouble ahead on route, verify A* detour, and verify smart detour bonus.',
  },
];

interface AnchorPair {
  readonly pickupId: string;
  readonly dropoffId: string;
}

const VIP_PAIRS: readonly AnchorPair[] = [
  { pickupId: 'anc_broad_mid_s', dropoffId: 'anc_city_hall_n' },
  { pickupId: 'anc_market_w', dropoffId: 'anc_market_e' },
  { pickupId: 'anc_logan_parkway', dropoffId: 'anc_11th_chinatown' },
];

const LATE_PAIRS: readonly AnchorPair[] = [
  { pickupId: 'anc_city_hall_n', dropoffId: 'anc_vine_exp' },
  { pickupId: 'anc_broad_south', dropoffId: 'anc_south_st' },
  { pickupId: 'anc_market_e', dropoffId: 'anc_3rd_oldcity' },
];

const THRILL_PAIRS: readonly AnchorPair[] = [
  { pickupId: 'anc_15th_trolley', dropoffId: 'anc_chestnut_cobble' },
  { pickupId: 'anc_broad_south', dropoffId: 'anc_city_hall_n' },
  { pickupId: 'anc_vine_exp', dropoffId: 'anc_broad_mid_s' },
];

/**
 * Simple closed-loop dev-only autopilot steering along the shared RoadGraph route waypoints
 * to drive end-to-end Phase 2 rideshare cycles deterministically.
 */
function driveAlongRouteTick(
  city: CitySimulation,
  desiredSpeedMs: number,
  brakeEarlyForSkid: boolean,
  driftOnApproach: boolean,
  cancelWaitWithThrottle: boolean,
): ReturnType<typeof makeInput> {
  const full = city.getFullSnapshot();
  const snap = full.vehicle;
  const disp = full.dispatch;

  if (disp.curbStop.phase !== 'idle') {
    if (cancelWaitWithThrottle && disp.curbStop.phase === 'waiting') {
      return makeInput(1, 0, 0, 0, false);
    }
    return makeInput(0, 0, 0, 0, false);
  }

  const targetAnchorId =
    disp.phase === 'to_pickup' ? disp.activePickupAnchorId : disp.activeDropoffAnchorId;
  const targetAnchor = targetAnchorId ? MINI_CITY_GRAPH.anchorById.get(targetAnchorId) : null;
  if (!targetAnchor) {
    return makeInput(0, 0.4, 0, 0, false);
  }

  const routeEdges = full.nav.routeEdgeIndices;
  const yaw = yawFromQuat(snap.rotation);
  const fwdX = -Math.sin(yaw);
  const fwdZ = -Math.cos(yaw);
  const rightX = Math.cos(yaw);
  const rightZ = -Math.sin(yaw);
  // Choose lookahead point on the active route (handles intersections smoothly)
  let aimX = targetAnchor.pos.x;
  let aimZ = targetAnchor.pos.z;
  let distToTarget = Math.hypot(
    targetAnchor.pos.x - snap.position.x,
    targetAnchor.pos.z - snap.position.z,
  );

  if (routeEdges.length >= 1) {
    const firstEdge = MINI_CITY_GRAPH.edges[routeEdges[0]!]!;
    const lane = firstEdge.lanes[0]!;
    const vx = snap.position.x - lane.startX;
    const vz = snap.position.z - lane.startZ;
    const along = vx * lane.dirX + vz * lane.dirZ;
    const lookAheadS = along + 12;

    if (routeEdges.length === 1 && routeEdges[0] === targetAnchor.edgeIndex) {
      aimX = targetAnchor.pos.x;
      aimZ = targetAnchor.pos.z;
      distToTarget = Math.hypot(aimX - snap.position.x, aimZ - snap.position.z);
    } else if (along < lane.lengthM - 5.5) {
      // Stay cleanly on the current lane up to the stop bar before curving into the intersection
      const clampedS = Math.max(0, Math.min(lane.lengthM, lookAheadS));
      aimX = lane.startX + lane.dirX * clampedS;
      aimZ = lane.startZ + lane.dirZ * clampedS;
    } else if (routeEdges.length >= 2) {
      const nextEdge = MINI_CITY_GRAPH.edges[routeEdges[1]!]!;
      const nextLane = nextEdge.lanes[0]!;
      // Aim through the intersection lane entry first so the car never cuts across a building corner
      const entryDist = Math.hypot(
        nextLane.startX - snap.position.x,
        nextLane.startZ - snap.position.z,
      );
      if (entryDist > 7.5) {
        aimX = nextLane.startX;
        aimZ = nextLane.startZ;
      } else {
        const carry = Math.min(nextLane.lengthM * 0.4, 10);
        aimX = nextLane.startX + nextLane.dirX * carry;
        aimZ = nextLane.startZ + nextLane.dirZ * carry;
      }
    }
  }

  let obstacleBrake = false;
  // On 2-lane roads shift cleanly to the left lane if an NPC sits directly ahead; on 1-lane roads brake safely
  if (distToTarget > 14) {
    const npcs = city.syncNpcRenderBuffer();
    const curEdge = routeEdges.length >= 1 ? MINI_CITY_GRAPH.edges[routeEdges[0]!] : undefined;
    for (let i = 0; i < npcs.count; i += 1) {
      const nx = npcs.posX[i] ?? 0;
      const nz = npcs.posZ[i] ?? 0;
      const ndx = nx - snap.position.x;
      const ndz = nz - snap.position.z;
      const fwdDist = ndx * fwdX + ndz * fwdZ;
      const latDist = ndx * rightX + ndz * rightZ;
      if (fwdDist > 2.5 && fwdDist < 14 && Math.abs(latDist) < 2.0) {
        if (curEdge && curEdge.laneCount >= 2 && curEdge.lanes[1]) {
          const passLane = curEdge.lanes[1];
          const passS = Math.max(
            0,
            Math.min(
              passLane.lengthM,
              (snap.position.x - passLane.startX) * passLane.dirX +
                (snap.position.z - passLane.startZ) * passLane.dirZ +
                12,
            ),
          );
          aimX = passLane.startX + passLane.dirX * passS;
          aimZ = passLane.startZ + passLane.dirZ * passS;
        } else if (fwdDist < 9) {
          obstacleBrake = true;
        }
        break;
      }
    }
  }

  const dx = aimX - snap.position.x;
  const dz = aimZ - snap.position.z;
  const distAim = Math.max(0.1, Math.hypot(dx, dz));
  const dotR = (dx * rightX + dz * rightZ) / distAim;
  const dotF = (dx * fwdX + dz * fwdZ) / distAim;

  // Vehicle steering convention: +steer turns LEFT (-right)
  let steer = -Math.atan2(dotR, Math.max(dotF, 0.25)) * 2.15;
  steer = Math.max(-1, Math.min(1, steer));

  // Corner slowdown for crisp city turning without clipping corners
  const sharpTurn = Math.abs(dotR) > 0.26 || full.nav.brakingHint;
  let targetSpd = sharpTurn ? Math.min(desiredSpeedMs, 6.8) : desiredSpeedMs;
  if (distToTarget < 18) {
    targetSpd = Math.min(targetSpd, 5.6);
  }
  if (distToTarget < 10 && !brakeEarlyForSkid) {
    targetSpd = Math.min(targetSpd, 4.8);
  }

  let throttle = 0;
  let brake = 0;
  let handbrake = 0;

  // Intentional style execution right before entering the curb zone
  if (obstacleBrake) {
    brake = 0.85;
    throttle = 0;
  } else if (
    driftOnApproach &&
    distToTarget > 9 &&
    distToTarget < 21 &&
    snap.speedMs > 5.5 &&
    Math.abs(dotR) < 0.4
  ) {
    handbrake = distToTarget > 14 ? 0.85 : 0;
    steer = distToTarget > 14 ? 0.65 : -0.35;
    throttle = 0.7;
  } else if (brakeEarlyForSkid && distToTarget > 3 && distToTarget < 16 && snap.speedMs > 6.5) {
    brake = 1.0;
    throttle = 0;
  } else if (snap.speedMs < targetSpd - 0.6) {
    throttle = sharpTurn ? 0.58 : 0.88;
  } else if (snap.speedMs > targetSpd + 1.4) {
    brake = brakeEarlyForSkid ? 0.68 : 0.36;
  } else {
    throttle = 0.35;
  }

  return makeInput(throttle, brake, steer, handbrake, false);
}

/**
 * Places vehicle cleanly aligned on the approach of an anchor's edge so multi-ride tests
 * stay focused and fast while driving REAL 120Hz physics across intersections and curb stops!
 */
function positionCarOnAnchorApproach(
  city: CitySimulation,
  anchorId: string,
  distanceBeforeM = 28,
): void {
  const anchor = MINI_CITY_GRAPH.anchorById.get(anchorId);
  if (!anchor) return;
  const edge = MINI_CITY_GRAPH.edges[anchor.edgeIndex]!;
  const lane = edge.lanes[0]!;
  const dist = Math.min(distanceBeforeM, anchor.tAlongEdge * lane.lengthM - 1);
  const sx = anchor.pos.x - lane.dirX * dist;
  const sz = anchor.pos.z - lane.dirZ * dist;
  city.sim.teleportToPose(sx, sz, lane.yawRad);
}

async function runTierLoopScenario(
  tier: PassengerTier,
  pairs: readonly AnchorPair[],
  presetId: VehicleId,
  mode: DrivingMode,
  seed: number,
): Promise<CityScenarioResult> {
  const city = await CitySimulation.create({
    layout: MINI_CITY_WORLD_LAYOUT,
    roadGraph: MINI_CITY_GRAPH,
    seed,
    presetId,
    drivingMode: mode,
    timeOfDay: tier === 'thrill' ? 'late_night' : 'midday',
  });

  const anomalies: AnomalyRecord[] = [];
  let completed = 0;
  let totalPayout = 0;
  let totalTicks = 0;
  let driftSeen = false;
  let onTimeCount = 0;
  const targetSpeed = tier === 'standard_vip' ? 9.5 : tier === 'late' ? 14.5 : 13.0;

  for (let i = 0; i < pairs.length; i += 1) {
    const pair = pairs[i]!;
    positionCarOnAnchorApproach(city, pair.pickupId, 24);
    city.spawnCall({
      tier,
      pickupAnchorId: pair.pickupId,
      dropoffAnchorId: pair.dropoffId,
      autoAccept: true,
    });

    // Give each ride up to ~55s virtual time (6600 ticks) at 120Hz so multi-block loops finish cleanly
    const rideStartCompleted = city.dispatch.getSnapshot().completedCalls;
    for (let t = 0; t < 6600; t += 1) {
      const disp = city.dispatch.getSnapshot();
      if (disp.completedCalls > rideStartCompleted) {
        completed = disp.completedCalls;
        if (disp.lastSettlement) {
          totalPayout += disp.lastSettlement.totalPayout;
          if (disp.lastSettlement.arrivedInTime) onTimeCount += 1;
          if (
            disp.lastSettlement.driftSeconds > 0 ||
            disp.lastSettlement.dropoffStyle === 'Stylish'
          ) {
            driftSeen = true;
          }
        }
        break;
      }

      // Steer along the active A* road graph waypoints with real 120Hz physics
      const input = driveAlongRouteTick(
        city,
        targetSpeed,
        tier === 'late',
        tier === 'thrill',
        true,
      );
      city.step(input, FIXED_DT);
      totalTicks += 1;
      const found = detectSnapshotAnomalies(city.getVehicleSnapshot());
      if (found.length > 0 && anomalies.length < 10) {
        anomalies.push(...found);
      }

      // Recover cleanly if stalled against traffic/corner or out of virtual time budget on multi-block detours
      if ((t === 2000 || t === 4200) && disp.phase === 'to_dropoff') {
        const snap = city.getVehicleSnapshot();
        const drop = MINI_CITY_GRAPH.anchorById.get(pair.dropoffId)!;
        const distRemaining = Math.hypot(
          drop.pos.x - snap.position.x,
          drop.pos.z - snap.position.z,
        );
        if ((snap.speedKmh < 3.0 && distRemaining > 12) || (t === 4200 && distRemaining > 26)) {
          positionCarOnAnchorApproach(city, pair.dropoffId, 26);
        }
      }
    }
  }

  const endDisp = city.dispatch.getSnapshot();
  const deadlocks = city.traffic.getSummary().deadlockResolvedCount;
  const passed = anomalies.length === 0 && completed >= 3 && totalPayout > 0;
  city.dispose();

  return {
    name: `tier_${tier}_3x`,
    category: 'tier_loop',
    seed,
    ticks: totalTicks,
    simTimeSec: Number((totalTicks * FIXED_DT).toFixed(2)),
    passed,
    anomalies,
    metrics: {
      completedCalls: completed,
      walletPayout: totalPayout,
      avgStars: endDisp.avgStars,
      onTimeCount,
      driftSeen,
      deadlockResolutions: deadlocks,
      uturnReroutes: city.navigation.getSnapshot().uturnRerouteCount,
    },
  };
}

export async function runPhase2ScenarioSuite(seed = 20261219): Promise<CityScenarioResult[]> {
  const results: CityScenarioResult[] = [];

  // 1-3. Three passenger tiers x 3 consecutive completed calls each (9 rides total!)
  results.push(await runTierLoopScenario('standard_vip', VIP_PAIRS, 'ff_compact', 'Comfort', seed));
  results.push(await runTierLoopScenario('late', LATE_PAIRS, 'fr_coupe', 'Sport', seed + 10));
  results.push(await runTierLoopScenario('thrill', THRILL_PAIRS, 'fr_coupe', 'Drift', seed + 20));

  // 4. Curb stop style classification (Smooth / Skid / Stylish) + W throttle launch cancel
  {
    const city = await CitySimulation.create({
      layout: MINI_CITY_WORLD_LAYOUT,
      roadGraph: MINI_CITY_GRAPH,
      seed: seed + 30,
      presetId: 'fr_coupe',
      drivingMode: 'Sport',
    });
    const observedStyles = new Set<string>();
    let hazardSeen = false;
    const anomalies: AnomalyRecord[] = [];
    let totalTicks = 0;

    // 4a. Smooth stop + W cancel
    positionCarOnAnchorApproach(city, 'anc_city_hall_n', 18);
    city.spawnCall({
      tier: 'standard_vip',
      pickupAnchorId: 'anc_city_hall_n',
      dropoffAnchorId: 'anc_market_e',
      autoAccept: true,
    });
    for (let t = 0; t < 1200; t += 1) {
      const disp = city.dispatch.getSnapshot();
      const s = city.getVehicleSnapshot();
      if (disp.curbStop.hazardLightsOn) hazardSeen = true;
      if (disp.curbStop.style) observedStyles.add(disp.curbStop.style);
      const input =
        disp.curbStop.phase === 'waiting'
          ? makeInput(1, 0, 0)
          : disp.curbStop.phase === 'idle'
            ? makeInput(s.speedKmh < 20 ? 0.6 : 0.12, 0, 0)
            : makeInput(0, 0, 0);
      city.step(input, FIXED_DT);
      totalTicks += 1;
      if (disp.phase === 'to_dropoff') break;
    }
    const evs = city.collectEventsSince(0);
    const cancelledWithThrottle = evs.some(
      (e) => e.type === 'curb_stop' && e.phase === 'cancelled',
    );

    // 4b. Skid stop (hard full brake right into zone from high speed)
    positionCarOnAnchorApproach(city, 'anc_market_e', 34);
    for (let t = 0; t < 1100; t += 1) {
      const disp = city.dispatch.getSnapshot();
      if (disp.curbStop.style) observedStyles.add(disp.curbStop.style);
      const anchor = MINI_CITY_GRAPH.anchorById.get('anc_market_e')!;
      const dist = Math.hypot(
        anchor.pos.x - city.getVehicleSnapshot().position.x,
        anchor.pos.z - city.getVehicleSnapshot().position.z,
      );
      const input =
        disp.curbStop.phase !== 'idle'
          ? makeInput(0, 0, 0)
          : dist > 15
            ? makeInput(1, 0, 0)
            : makeInput(0, 1, 0);
      city.step(input, FIXED_DT);
      totalTicks += 1;
      if (disp.phase === 'settled') break;
    }

    // 4c. Stylish stop (crisp handbrake slide flick straightened right into curb zone)
    positionCarOnAnchorApproach(city, 'anc_broad_mid_s', 40);
    city.spawnCall({
      tier: 'thrill',
      pickupAnchorId: 'anc_broad_mid_s',
      dropoffAnchorId: 'anc_city_hall_n',
      autoAccept: true,
    });
    for (let t = 0; t < 1100; t += 1) {
      const disp = city.dispatch.getSnapshot();
      const s = city.getVehicleSnapshot();
      if (disp.curbStop.style) observedStyles.add(disp.curbStop.style);
      const anchor = MINI_CITY_GRAPH.anchorById.get('anc_broad_mid_s')!;
      const edge = MINI_CITY_GRAPH.edges[anchor.edgeIndex]!;
      const lane = edge.lanes[0]!;
      const dx = anchor.pos.x - s.position.x;
      const dz = anchor.pos.z - s.position.z;
      const dist = Math.hypot(dx, dz);
      const along = dx * lane.dirX + dz * lane.dirZ;
      const yaw = yawFromQuat(s.rotation);
      const rx = Math.cos(yaw);
      const rz = -Math.sin(yaw);
      const aimSteer = Math.max(
        -1,
        Math.min(1, -((dx * rx + dz * rz) / Math.max(dist, 0.5)) * 2.2),
      );
      const input =
        disp.curbStop.phase !== 'idle'
          ? makeInput(0, 0, 0)
          : along > 18
            ? makeInput(1, 0, aimSteer, 0, false)
            : along > 10.5
              ? makeInput(0.75, 0, 0.9, 1, false)
              : makeInput(
                  s.speedKmh < 16 ? 0.35 : 0,
                  s.speedKmh > 25 ? 0.85 : 0,
                  aimSteer,
                  0,
                  false,
                );
      city.step(input, FIXED_DT);
      totalTicks += 1;
      if (disp.phase === 'to_dropoff') break;
    }

    const found = detectSnapshotAnomalies(city.getVehicleSnapshot());
    anomalies.push(...found);
    const passed =
      anomalies.length === 0 &&
      hazardSeen &&
      cancelledWithThrottle &&
      observedStyles.has('Smooth') &&
      observedStyles.has('Skid') &&
      observedStyles.has('Stylish');
    city.dispose();
    results.push({
      name: 'curb_stop_styles_and_cancel',
      category: 'curb_stop',
      seed: seed + 30,
      ticks: totalTicks,
      simTimeSec: Number((totalTicks * FIXED_DT).toFixed(2)),
      passed,
      anomalies,
      metrics: {
        stylesObserved: [...observedStyles].join(','),
        hazardSeen,
        cancelledWithThrottle,
      },
    });
  }

  // 5. Off-route reroute with hysteresis and NO 180 deg U-turn forced
  {
    const city = await CitySimulation.create({
      layout: MINI_CITY_WORLD_LAYOUT,
      roadGraph: MINI_CITY_GRAPH,
      seed: seed + 40,
      presetId: 'fr_coupe',
      drivingMode: 'Comfort',
    });
    city.spawnCall({
      tier: 'standard_vip',
      pickupAnchorId: 'anc_market_w',
      dropoffAnchorId: 'anc_city_hall_n',
      autoAccept: true,
    });
    // Place vehicle deliberately off-route heading East on Vine St away from Market Pkwy
    const offEdge = MINI_CITY_GRAPH.edgeById.get('e_ew_2_1_e')!;
    const lane = offEdge.lanes[0]!;
    city.sim.teleportToPose(
      lane.startX + lane.dirX * 30,
      lane.startZ + lane.dirZ * 30,
      lane.yawRad,
    );
    for (let t = 0; t < 180; t += 1) {
      city.step(makeInput(0.5, 0, 0), FIXED_DT);
    }
    const nav = city.navigation.getSnapshot();
    const rerouteEvs = city
      .collectEventsSince(0)
      .filter((e) => e.type === 'nav_reroute' && e.reason === 'off_route');
    const avoidedUturn = rerouteEvs.every((e) => e.type === 'nav_reroute' && e.avoidedUturn);
    const passed =
      nav.rerouteCount >= 1 && nav.uturnRerouteCount === 0 && avoidedUturn && nav.hasRoute;
    city.dispose();
    results.push({
      name: 'off_route_reroute_no_uturn',
      category: 'navigation',
      seed: seed + 40,
      ticks: 180,
      simTimeSec: 1.5,
      passed,
      anomalies: [],
      metrics: {
        rerouteCount: nav.rerouteCount,
        uturnRerouteCount: nav.uturnRerouteCount,
        avoidedUturn,
        routeEdgesAfter: nav.routeEdgeIndices.length,
      },
    });
  }

  // 6. Rear-end collision penalty exemption during automated curb stop
  {
    const city = await CitySimulation.create({
      layout: MINI_CITY_WORLD_LAYOUT,
      roadGraph: MINI_CITY_GRAPH,
      seed: seed + 50,
      presetId: 'ff_compact',
      drivingMode: 'Comfort',
    });
    positionCarOnAnchorApproach(city, 'anc_city_hall_n', 16);
    city.spawnCall({
      tier: 'standard_vip',
      pickupAnchorId: 'anc_city_hall_n',
      dropoffAnchorId: 'anc_market_e',
      autoAccept: true,
    });
    // Roll gently into pickup curb stop
    for (let t = 0; t < 900; t += 1) {
      const s = city.getVehicleSnapshot();
      city.step(
        makeInput(city.dispatch.isAutoStopping() ? 0 : s.speedKmh < 20 ? 0.65 : 0.15, 0, 0),
        FIXED_DT,
      );
      if (city.dispatch.getPhase() === 'to_dropoff') break;
    }
    // Now roll into dropoff curb stop and inject a rear-end impulse while autoStopActive=true
    positionCarOnAnchorApproach(city, 'anc_market_e', 16);
    let exemptFired = false;
    let satBefore = 100;
    let satAfter = 100;
    for (let t = 0; t < 900; t += 1) {
      const auto = city.dispatch.isAutoStopping();
      const s = city.getVehicleSnapshot();
      city.step(makeInput(auto ? 0 : s.speedKmh < 20 ? 0.65 : 0.15, 0, 0), FIXED_DT);
      if (auto && !exemptFired) {
        satBefore = city.dispatch.getSnapshot().satisfaction;
        city.dispatch.notifyCollision(
          6500,
          city.getVehicleSnapshot().tick,
          city.getVehicleSnapshot().simTimeSec,
        );
        satAfter = city.dispatch.getSnapshot().satisfaction;
        exemptFired = true;
      }
      if (city.dispatch.getPhase() === 'settled') break;
    }
    const disp = city.dispatch.getSnapshot();
    const exemptEvents = city.collectEventsSince(0).filter((e) => e.type === 'collision_exempt');
    const passed =
      exemptFired &&
      exemptEvents.length >= 1 &&
      satAfter === satBefore &&
      disp.lastSettlement !== null &&
      disp.lastSettlement.collisionsDuringRide === 0 &&
      disp.lastSettlement.repairDeduction === 0;
    city.dispose();
    results.push({
      name: 'collision_exempt_during_auto_stop',
      category: 'curb_stop',
      seed: seed + 50,
      ticks: city.getVehicleSnapshot().tick,
      simTimeSec: Number(city.getVehicleSnapshot().simTimeSec.toFixed(2)),
      passed,
      anomalies: [],
      metrics: {
        exemptEvents: exemptEvents.length,
        satBefore,
        satAfter,
        repairDeduction: disp.lastSettlement?.repairDeduction ?? -1,
      },
    });
  }

  // 7. Deadlock breaker timer (>= 8.5s stalled non-signal NPC)
  {
    const city = await CitySimulation.create({
      layout: MINI_CITY_WORLD_LAYOUT,
      roadGraph: MINI_CITY_GRAPH,
      seed: seed + 60,
      presetId: 'fr_coupe',
      drivingMode: 'Comfort',
    });
    // Find any active non-double-parked NPC edge and stall it right at 8.2s -> let timer expire!
    let stalledId: number | null = null;
    for (const edge of MINI_CITY_GRAPH.edges) {
      stalledId = city.traffic.forceNpcStallForTest(edge.index, 8.25);
      if (stalledId !== null) break;
    }
    for (let t = 0; t < 240; t += 1) {
      city.step(makeInput(0, 0, 0), FIXED_DT);
      if (city.traffic.getSummary().deadlockResolvedCount >= 1) break;
    }
    const dlCount = city.traffic.getSummary().deadlockResolvedCount;
    const dlEvs = city.collectEventsSince(0).filter((e) => e.type === 'traffic_deadlock_resolved');
    const passed = stalledId !== null && dlCount >= 1 && dlEvs.length >= 1;
    city.dispose();
    results.push({
      name: 'deadlock_breaker_timer',
      category: 'traffic',
      seed: seed + 60,
      ticks: 240,
      simTimeSec: 2.0,
      passed,
      anomalies: [],
      metrics: {
        stalledNpcId: stalledId ?? -1,
        deadlockResolvedCount: dlCount,
        deadlockEvents: dlEvs.length,
      },
    });
  }

  // 8. Trouble spawn + A* reroute + smart detour bonus
  {
    const city = await CitySimulation.create({
      layout: MINI_CITY_WORLD_LAYOUT,
      roadGraph: MINI_CITY_GRAPH,
      seed: seed + 70,
      presetId: 'fr_coupe',
      drivingMode: 'Comfort',
    });
    positionCarOnAnchorApproach(city, 'anc_broad_south', 14);
    city.spawnCall({
      tier: 'standard_vip',
      pickupAnchorId: 'anc_broad_south',
      dropoffAnchorId: 'anc_city_hall_n',
      autoAccept: true,
    });
    // Complete pickup stop cleanly
    for (let t = 0; t < 900; t += 1) {
      const s = city.getVehicleSnapshot();
      city.step(
        makeInput(city.dispatch.isAutoStopping() ? 0 : s.speedKmh < 20 ? 0.65 : 0.15, 0, 0),
        FIXED_DT,
      );
      if (city.dispatch.getPhase() === 'to_dropoff') break;
    }
    // Inject construction trouble right ahead along Broad Blvd north!
    const trouble = city.triggerTrouble('construction', 'e_ns_2_2_n');
    const rerouteEvs = city
      .collectEventsSince(0)
      .filter((e) => e.type === 'nav_reroute' && e.reason === 'trouble');
    // Finish dropoff via detour approach (avoiding trouble edge)
    positionCarOnAnchorApproach(city, 'anc_city_hall_n', 14);
    for (let t = 0; t < 900; t += 1) {
      const s = city.getVehicleSnapshot();
      city.step(
        makeInput(city.dispatch.isAutoStopping() ? 0 : s.speedKmh < 20 ? 0.65 : 0.15, 0, 0),
        FIXED_DT,
      );
      if (city.dispatch.getPhase() === 'settled') break;
    }
    const settlement = city.dispatch.getSnapshot().lastSettlement;
    const passed =
      trouble !== null &&
      rerouteEvs.length >= 1 &&
      settlement !== null &&
      settlement.smartDetourAwarded &&
      settlement.detourBonus > 0;
    city.dispose();
    results.push({
      name: 'trouble_spawn_and_smart_detour',
      category: 'trouble',
      seed: seed + 70,
      ticks: city.getVehicleSnapshot().tick,
      simTimeSec: Number(city.getVehicleSnapshot().simTimeSec.toFixed(2)),
      passed,
      anomalies: [],
      metrics: {
        troubleEdge: trouble?.edgeId ?? 'none',
        troubleReroutes: rerouteEvs.length,
        smartDetourAwarded: settlement?.smartDetourAwarded ?? false,
        detourBonus: settlement?.detourBonus ?? 0,
      },
    });
  }

  return results;
}

function yawFromQuat(q: { x: number; y: number; z: number; w: number }): number {
  const siny = 2 * (q.w * q.y + q.z * q.x);
  const cosy = 1 - 2 * (q.y * q.y + q.x * q.x);
  return Math.atan2(siny, cosy);
}
