import { HeadlessSimulation, parseReplayDocument, type ReplayDocument } from '../../src/core';
import { WHITEBOX_TEST_TRACK } from '../../src/data/whitebox-track';
import {
  DRIVING_MODE_ORDER,
  FIXED_DT,
  MAX_PHYSICS_SPEED_MS,
  VEHICLE_PRESET_ORDER,
  type DrivingMode,
  type RawInputFrame,
  type SimEvent,
  type SurfaceTag,
  type VehicleId,
  type VehicleSnapshot,
} from '../../src/shared';

export interface AnomalyRecord {
  readonly tick: number;
  readonly kind:
    'nan_or_inf' | 'rollover' | 'speed_runaway' | 'spinout' | 'ground_fall' | 'out_of_bounds';
  readonly detail: string;
}

export interface ScenarioResult {
  readonly name: string;
  readonly presetId: VehicleId;
  readonly drivingMode: DrivingMode;
  readonly seed: number;
  readonly ticks: number;
  readonly simTimeSec: number;
  readonly passed: boolean;
  readonly anomalies: AnomalyRecord[];
  readonly metrics: Record<string, number | string | boolean>;
  readonly replay: ReplayDocument | null;
}

export function makeInput(
  throttle = 0,
  brake = 0,
  steer = 0,
  handbrake = 0,
  isDigitalSteer = true,
): RawInputFrame {
  return {
    throttle,
    brake,
    steer,
    handbrake,
    mouseSteerNorm: 0,
    freelookYaw: 0,
    freelookPitch: 0,
    isDigitalSteer,
    gearShiftRequest: 0,
  };
}

export function detectSnapshotAnomalies(snap: Readonly<VehicleSnapshot>): AnomalyRecord[] {
  const anomalies: AnomalyRecord[] = [];
  const nums = [
    snap.position.x,
    snap.position.y,
    snap.position.z,
    snap.rotation.x,
    snap.rotation.y,
    snap.rotation.z,
    snap.rotation.w,
    snap.linearVelocity.x,
    snap.linearVelocity.y,
    snap.linearVelocity.z,
    snap.angularVelocity.x,
    snap.angularVelocity.y,
    snap.angularVelocity.z,
    snap.speedKmh,
    snap.engineRpm,
    snap.uprightDot,
  ];
  if (nums.some((n) => !Number.isFinite(n))) {
    anomalies.push({
      tick: snap.tick,
      kind: 'nan_or_inf',
      detail: 'Non-finite value detected in vehicle state',
    });
    return anomalies;
  }
  if (snap.position.y < -1.0 || snap.position.y > 20.0) {
    anomalies.push({
      tick: snap.tick,
      kind: 'ground_fall',
      detail: `Abnormal chassis Y=${snap.position.y.toFixed(2)}m`,
    });
  }
  if (snap.uprightDot < 0.35) {
    anomalies.push({
      tick: snap.tick,
      kind: 'rollover',
      detail: `Chassis tilted/inverted uprightDot=${snap.uprightDot.toFixed(3)}`,
    });
  }
  // Rapier returns f32 velocities. A launch clipped by the post-step safety
  // clamp never reaches 320 km/h, but still invalidates a driving result.
  if (
    snap.speedKmh > 320 ||
    (snap.lastImpulseNs > 0 && snap.speedMs >= MAX_PHYSICS_SPEED_MS - 1e-4)
  ) {
    anomalies.push({
      tick: snap.tick,
      kind: 'speed_runaway',
      detail: `Runaway speed=${snap.speedKmh.toFixed(1)} km/h`,
    });
  }
  if (Math.abs(snap.yawRateRadS) > 6.5) {
    anomalies.push({
      tick: snap.tick,
      kind: 'spinout',
      detail: `Excessive yawRate=${snap.yawRateRadS.toFixed(2)} rad/s`,
    });
  }
  return anomalies;
}

function runWithMonitor(
  sim: HeadlessSimulation,
  ticks: number,
  inputFn: (localTick: number, snap: Readonly<VehicleSnapshot>) => RawInputFrame,
  anomalies: AnomalyRecord[],
  onTick?: (snap: Readonly<VehicleSnapshot>) => void,
): void {
  for (let i = 0; i < ticks; i += 1) {
    const input = inputFn(i, sim.getSnapshot());
    sim.step(input, FIXED_DT);
    const snap = sim.getSnapshot();
    const found = detectSnapshotAnomalies(snap);
    if (found.length > 0 && anomalies.length < 10) {
      anomalies.push(...found);
    }
    onTick?.(snap);
  }
}

export async function runPhase1ScenarioSuite(seed = 20261219): Promise<ScenarioResult[]> {
  const results: ScenarioResult[] = [];
  const sim = await HeadlessSimulation.create({
    layout: WHITEBOX_TEST_TRACK,
    seed,
    presetId: 'fr_coupe',
    drivingMode: 'Comfort',
  });

  // 1. Straight acceleration + full braking on asphalt
  {
    sim.reset(seed, 'fr_coupe', 'Comfort');
    const anomalies: AnomalyRecord[] = [];
    let maxSpeedKmh = 0;
    let minLongG = 0;
    let minVisualPitch = 0;
    let maxPitchRatio = 0;
    let absTriggered = false;
    let maxGearSeen = 1;
    runWithMonitor(
      sim,
      900,
      (t, snap) => {
        if (t < 480) return makeInput(1, 0, 0);
        // Release service brake once stopped so automatic S-to-reverse doesn't back up
        return snap.forwardSpeedMs > 0.4 ? makeInput(0, 1, 0) : makeInput(0, 0, 0);
      },
      anomalies,
      (snap) => {
        maxSpeedKmh = Math.max(maxSpeedKmh, snap.speedKmh);
        maxGearSeen = Math.max(maxGearSeen, snap.gear);
        minLongG = Math.min(minLongG, snap.weightTransfer.longG);
        minVisualPitch = Math.min(minVisualPitch, snap.weightTransfer.visualPitchRad);
        if (Math.abs(snap.weightTransfer.pitchRad) > 0.005) {
          maxPitchRatio = Math.max(
            maxPitchRatio,
            Math.abs(snap.weightTransfer.visualPitchRad / snap.weightTransfer.pitchRad),
          );
        }
        if (snap.absActive) absTriggered = true;
      },
    );
    const endSnap = sim.getSnapshot();
    const passed =
      anomalies.length === 0 &&
      maxSpeedKmh > 75 &&
      minLongG < -0.3 &&
      minVisualPitch < -0.005 &&
      maxPitchRatio >= 1.29 &&
      endSnap.speedKmh < 8;
    results.push({
      name: 'straight_accel_and_brake',
      presetId: 'fr_coupe',
      drivingMode: 'Comfort',
      seed,
      ticks: endSnap.tick,
      simTimeSec: Number(endSnap.simTimeSec.toFixed(2)),
      passed,
      anomalies,
      metrics: {
        maxSpeedKmh: Number(maxSpeedKmh.toFixed(1)),
        endSpeedKmh: Number(endSnap.speedKmh.toFixed(1)),
        minLongG: Number(minLongG.toFixed(2)),
        visualPitchExagRatio: Number(maxPitchRatio.toFixed(2)),
        absTriggered,
        maxGear: maxGearSeen,
      },
      replay: passed ? null : sim.captureReplay(),
    });
  }

  // 2. Constant-radius cornering (load transfer + Wide Slip Plateau + roll sign)
  {
    sim.reset(seed + 1, 'fr_coupe', 'Sport');
    const anomalies: AnomalyRecord[] = [];
    let minLatG = 0;
    let minVisualRoll = 0;
    let minUpright = 1;
    let maxSlipDeg = 0;
    runWithMonitor(
      sim,
      780,
      (t) => {
        if (t < 240) return makeInput(1, 0, 0);
        if (t < 660) return makeInput(0.55, 0, 0.72, 0, false);
        return makeInput(0, 0.4, 0);
      },
      anomalies,
      (snap) => {
        minLatG = Math.min(minLatG, snap.weightTransfer.latG);
        minVisualRoll = Math.min(minVisualRoll, snap.weightTransfer.visualRollRad);
        minUpright = Math.min(minUpright, snap.uprightDot);
        maxSlipDeg = Math.max(maxSlipDeg, Math.abs(snap.slipAngleDeg));
      },
    );
    const passed =
      anomalies.length === 0 && minLatG < -0.35 && minVisualRoll < -0.01 && minUpright > 0.85;
    const endSnap = sim.getSnapshot();
    results.push({
      name: 'steady_cornering_left',
      presetId: 'fr_coupe',
      drivingMode: 'Sport',
      seed: seed + 1,
      ticks: endSnap.tick,
      simTimeSec: Number(endSnap.simTimeSec.toFixed(2)),
      passed,
      anomalies,
      metrics: {
        minLatG: Number(minLatG.toFixed(2)),
        minVisualRollRad: Number(minVisualRoll.toFixed(4)),
        maxSlipDeg: Number(maxSlipDeg.toFixed(1)),
        minUprightDot: Number(minUpright.toFixed(3)),
      },
      replay: passed ? null : sim.captureReplay(),
    });
  }

  // 3. Surface transition: steer onto eastern cobblestone pad (x=32, z=-20)
  {
    sim.reset(seed + 2, 'awd_hatch', 'Comfort');
    const anomalies: AnomalyRecord[] = [];
    let sawCobble = false;
    let maxX = 0;
    runWithMonitor(
      sim,
      900,
      (_t, snap) => {
        // Closed-loop steering toward (32, -20)
        const targetX = 32;
        const dx = targetX - snap.position.x;
        const fwdX = -Math.sin(yawFromQuat(snap.rotation));
        const desiredHeadingX = Math.max(-0.55, Math.min(0.55, dx * 0.04));
        // Turning right requires negative steer (+X is right)
        const steer = Math.max(-0.7, Math.min(0.7, (fwdX - desiredHeadingX) * 2.2));
        return makeInput(snap.position.z < -40 ? 0.25 : 0.72, 0, steer, 0, false);
      },
      anomalies,
      (snap) => {
        if (snap.dominantSurface === 'cobblestone') sawCobble = true;
        maxX = Math.max(maxX, snap.position.x);
      },
    );
    const events: SimEvent[] = sim.collectEventsSince(0);
    const surfaceEvents = events.filter((e) => e.type === 'surface_change').length;
    const endSnap = sim.getSnapshot();
    const passed = anomalies.length === 0 && sawCobble && surfaceEvents >= 1;
    results.push({
      name: 'surface_transition_cobblestone',
      presetId: 'awd_hatch',
      drivingMode: 'Comfort',
      seed: seed + 2,
      ticks: endSnap.tick,
      simTimeSec: Number(endSnap.simTimeSec.toFixed(2)),
      passed,
      anomalies,
      metrics: {
        sawCobblestone: sawCobble,
        surfaceChangeEvents: surfaceEvents,
        maxX: Number(maxX.toFixed(1)),
        finalSurface: endSnap.dominantSurface,
      },
      replay: passed ? null : sim.captureReplay(),
    });
  }

  // 4. Surface transition: steer onto western wet trolley rail pad (x=-32, z=-20)
  {
    sim.reset(seed + 3, 'rr_classic', 'Sport');
    const anomalies: AnomalyRecord[] = [];
    let sawRail = false;
    let minX = 0;
    let maxRailUtil = 0;
    runWithMonitor(
      sim,
      900,
      (_t, snap) => {
        const targetX = -32;
        const dx = targetX - snap.position.x;
        const fwdX = -Math.sin(yawFromQuat(snap.rotation));
        const desiredHeadingX = Math.max(-0.55, Math.min(0.55, dx * 0.04));
        const steer = Math.max(-0.7, Math.min(0.7, (fwdX - desiredHeadingX) * 2.2));
        const onRail = snap.dominantSurface === 'trolley_rail';
        return makeInput(
          onRail && snap.speedKmh > 60 ? 0.9 : 0.72,
          onRail && snap.position.z < -30 ? 0.8 : 0,
          steer,
          0,
          false,
        );
      },
      anomalies,
      (snap) => {
        if (snap.dominantSurface === 'trolley_rail') {
          sawRail = true;
          maxRailUtil = Math.max(maxRailUtil, snap.maxGripUtilization);
        }
        minX = Math.min(minX, snap.position.x);
      },
    );
    const endSnap = sim.getSnapshot();
    const passed = anomalies.length === 0 && sawRail;
    results.push({
      name: 'surface_transition_trolley_rail',
      presetId: 'rr_classic',
      drivingMode: 'Sport',
      seed: seed + 3,
      ticks: endSnap.tick,
      simTimeSec: Number(endSnap.simTimeSec.toFixed(2)),
      passed,
      anomalies,
      metrics: {
        sawTrolleyRail: sawRail,
        minX: Number(minX.toFixed(1)),
        maxRailGripUtil: Number(maxRailUtil.toFixed(2)),
        finalSurface: endSnap.dominantSurface,
      },
      replay: passed ? null : sim.captureReplay(),
    });
  }

  // 5. Curb impact & anti-flip damping test (aim straight over curb_east_1 at x=13.4, z=10)
  {
    sim.reset(seed + 4, 'ff_compact', 'Comfort');
    const anomalies: AnomalyRecord[] = [];
    let minUpright = 1;
    let antiFlipSeen = false;
    runWithMonitor(
      sim,
      720,
      (_t, snap) => {
        const targetX = snap.position.z > 20 ? 13.4 : 8.0;
        const dx = targetX - snap.position.x;
        const fwdX = -Math.sin(yawFromQuat(snap.rotation));
        const desiredHeadingX = Math.max(-0.45, Math.min(0.45, dx * 0.05));
        const steer = Math.max(-0.6, Math.min(0.6, (fwdX - desiredHeadingX) * 2.5));
        return makeInput(0.85, 0, steer, 0, false);
      },
      anomalies,
      (snap) => {
        minUpright = Math.min(minUpright, snap.uprightDot);
        if (snap.antiFlipTorqueActive) antiFlipSeen = true;
      },
    );
    const endSnap = sim.getSnapshot();
    const passed = anomalies.length === 0 && minUpright > 0.7;
    results.push({
      name: 'curb_impact_anti_flip',
      presetId: 'ff_compact',
      drivingMode: 'Comfort',
      seed: seed + 4,
      ticks: endSnap.tick,
      simTimeSec: Number(endSnap.simTimeSec.toFixed(2)),
      passed,
      anomalies,
      metrics: {
        minUprightDot: Number(minUpright.toFixed(3)),
        finalUprightDot: Number(endSnap.uprightDot.toFixed(3)),
        antiFlipTriggered: antiFlipSeen,
        collisions: endSnap.totalCollisions,
      },
      replay: passed ? null : sim.captureReplay(),
    });
  }

  // 6. Full drivetrain x mode sweep (4 drivetrains x 3 modes = 12 runs)
  for (const presetId of VEHICLE_PRESET_ORDER) {
    for (const mode of DRIVING_MODE_ORDER) {
      const s =
        seed + 100 + VEHICLE_PRESET_ORDER.indexOf(presetId) * 10 + DRIVING_MODE_ORDER.indexOf(mode);
      sim.reset(s, presetId, mode);
      const anomalies: AnomalyRecord[] = [];
      let peakSpeedKmh = 0;
      let peakSlipDeg = 0;
      let minUpright = 1;
      const surfacesSeen = new Set<SurfaceTag>();
      runWithMonitor(
        sim,
        720,
        (t) => {
          if (t < 240) return makeInput(1, 0, 0);
          if (t < 420)
            return makeInput(0.8, 0, 0.78, t >= 300 && t < 320 && mode === 'Drift' ? 1 : 0);
          if (t < 580) return makeInput(0.8, 0, -0.78);
          return makeInput(0, 1, 0);
        },
        anomalies,
        (snap) => {
          peakSpeedKmh = Math.max(peakSpeedKmh, snap.speedKmh);
          peakSlipDeg = Math.max(peakSlipDeg, Math.abs(snap.slipAngleDeg));
          minUpright = Math.min(minUpright, snap.uprightDot);
          surfacesSeen.add(snap.dominantSurface);
        },
      );
      const endSnap = sim.getSnapshot();
      const minExpectedKmh = presetId === 'ff_compact' ? 42 : 46;
      const passed = anomalies.length === 0 && peakSpeedKmh > minExpectedKmh && minUpright > 0.7;
      results.push({
        name: `sweep_${presetId}_${mode.toLowerCase()}`,
        presetId,
        drivingMode: mode,
        seed: s,
        ticks: endSnap.tick,
        simTimeSec: Number(endSnap.simTimeSec.toFixed(2)),
        passed,
        anomalies,
        metrics: {
          peakSpeedKmh: Number(peakSpeedKmh.toFixed(1)),
          peakSlipDeg: Number(peakSlipDeg.toFixed(1)),
          minUprightDot: Number(minUpright.toFixed(3)),
          endSpeedKmh: Number(endSnap.speedKmh.toFixed(1)),
          surfacesSeen: [...surfacesSeen].join(','),
        },
        replay: passed ? null : sim.captureReplay(),
      });
    }
  }

  // 7. Replay determinism verification
  {
    sim.reset(seed + 500, 'rr_classic', 'Sport');
    for (let t = 0; t < 360; t += 1) {
      const steer = t > 120 && t < 260 ? 0.45 : t >= 260 ? -0.3 : 0;
      sim.step(makeInput(t < 300 ? 0.9 : 0, t >= 300 ? 0.7 : 0, steer), FIXED_DT);
    }
    const firstSnap = {
      x: sim.getSnapshot().position.x,
      y: sim.getSnapshot().position.y,
      z: sim.getSnapshot().position.z,
      speed: sim.getSnapshot().speedMs,
      tick: sim.getSnapshot().tick,
    };
    const rawReplay = sim.captureReplay();
    const parsed = parseReplayDocument(JSON.parse(JSON.stringify(rawReplay)));
    if (!parsed) {
      results.push({
        name: 'replay_determinism',
        presetId: 'rr_classic',
        drivingMode: 'Sport',
        seed: seed + 500,
        ticks: firstSnap.tick,
        simTimeSec: Number((firstSnap.tick * FIXED_DT).toFixed(2)),
        passed: false,
        anomalies: [{ tick: 0, kind: 'nan_or_inf', detail: 'Replay JSON failed schema parse' }],
        metrics: { parseOk: false },
        replay: rawReplay,
      });
    } else {
      sim.reset(parsed.seed, parsed.presetId, parsed.drivingMode);
      let sampleIdx = 0;
      let active = makeInput(0, 0, 0);
      for (let t = 0; t < parsed.totalTicks; t += 1) {
        const next = parsed.samples[sampleIdx];
        if (next && next.tick === t) {
          active = makeInput(
            next.throttle,
            next.brake,
            next.steer,
            next.handbrake,
            next.isDigitalSteer,
          );
          active.keyboardResponse = next.keyboardResponse ?? 100;
          if (next.assists) active.assists = next.assists;
          sampleIdx += 1;
        }
        sim.step(active, parsed.dtSec);
      }
      const replaySnap = sim.getSnapshot();
      const posErr = Math.hypot(
        replaySnap.position.x - firstSnap.x,
        replaySnap.position.y - firstSnap.y,
        replaySnap.position.z - firstSnap.z,
      );
      const speedErr = Math.abs(replaySnap.speedMs - firstSnap.speed);
      const passed = posErr < 1e-4 && speedErr < 1e-4 && replaySnap.tick === firstSnap.tick;
      results.push({
        name: 'replay_determinism',
        presetId: 'rr_classic',
        drivingMode: 'Sport',
        seed: seed + 500,
        ticks: replaySnap.tick,
        simTimeSec: Number(replaySnap.simTimeSec.toFixed(2)),
        passed,
        anomalies: [],
        metrics: {
          sampleCount: parsed.samples.length,
          positionErrorM: Number(posErr.toExponential(2)),
          speedErrorMs: Number(speedErr.toExponential(2)),
          tickMatch: replaySnap.tick === firstSnap.tick,
        },
        replay: passed ? null : parsed,
      });
    }
  }

  sim.dispose();
  return results;
}

function yawFromQuat(q: { x: number; y: number; z: number; w: number }): number {
  const siny = 2 * (q.w * q.y + q.z * q.x);
  const cosy = 1 - 2 * (q.y * q.y + q.x * q.x);
  return Math.atan2(siny, cosy);
}
