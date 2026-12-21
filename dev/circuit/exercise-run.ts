import { HeadlessSimulation } from '../../src/core/simulation';
import { circuitLayout, type Track } from '../../src/shared/circuit/track';
import { LapClock, PHYSICS_VERSION } from '../../src/shared/circuit/timing';
import { VEHICLE_PRESETS, type VehicleId, type DrivingMode } from '../../src/shared/presets';
import { DEFAULT_UPGRADE_LOADOUT, applyUpgradeLoadout } from '../../src/shared/upgrades';
import { Driver } from './driver';
import { ManeuverMetrics } from './metrics';
import { DeviceInput, type Device } from './devices';
import { command, type Exercise } from './exercises';

export interface Condition {
  episode: Exercise;
  seed: number;
  car: VehicleId;
  mode: DrivingMode;
  tuned: boolean;
  device: Device;
}
export interface Tape {
  eventTick: number;
  inputs: Float64Array;
}
const stride = 4;
const timeout = 120 * 45;

export async function exercise(
  track: Track,
  curve: Float64Array,
  condition: Condition,
  replay?: Tape,
) {
  const { episode: e, car, mode, tuned, device, seed } = condition;
  let start = 0;
  while (start + 1 < track.points.length && track.points[start + 1]!.s <= e.start) start++;
  const parts = tuned
    ? ({ suspension: 2, turbo: 2, tires: 2, brakes: 2 } as const)
    : DEFAULT_UPGRADE_LOADOUT;
  const spec = applyUpgradeLoadout(VEHICLE_PRESETS[car], parts).preset;
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, start),
    presetId: car,
    drivingMode: mode,
    seed,
  });
  try {
    sim.loadPreset(spec, true);
    const driver = new Driver(track, spec, seed);
    const adapter = new DeviceInput(device, spec);
    const v = sim.getSnapshot(),
      clock = new LapClock(track, start),
      loc = clock.loc;
    const data = new ManeuverMetrics(curve, timeout);
    const raw = driver.input;
    const inputs = replay?.inputs ?? new Float64Array(timeout * stride);
    let eventTick = -1,
      eventSpeed = 0,
      eventS = 0,
      brakingM = 0,
      brakingS = 0,
      kerbTicks = 0,
      grassTicks = 0,
      worstSide = 0,
      minClearance = Infinity,
      maxAir = 0,
      air = 0,
      status = 'timeout';
    const count = inputs.length / stride;
    for (let i = 0; i < count; i++) {
      const k = i * stride;
      if (replay) {
        raw.throttle = inputs[k]!;
        raw.brake = inputs[k + 1]!;
        raw.steer = inputs[k + 2]!;
        raw.mouseSteerNorm = inputs[k + 3]!;
        raw.isDigitalSteer = device === 'keyboard';
      } else {
        const active = command(driver, e, loc, v, eventTick);
        if (active && eventTick < 0) eventTick = i;
        adapter.update(raw, v);
        inputs[k] = raw.throttle;
        inputs[k + 1] = raw.brake;
        inputs[k + 2] = raw.steer;
        inputs[k + 3] = raw.mouseSteerNorm;
      }
      if (replay && replay.eventTick === i) eventTick = i;
      if (eventTick === i) {
        eventSpeed = v.speedKmh;
        eventS = loc.s;
      }
      const before = v.speedKmh,
        s0 = loc.s;
      sim.step(raw);
      clock.tick(v);
      worstSide = Math.max(worstSide, Math.abs(loc.lateral));
      minClearance = Math.min(minClearance, loc.height);
      air = v.groundedWheels ? 0 : air + 1;
      maxAir = Math.max(maxAir, air);
      if (eventTick >= 0) {
        data.sample(v, loc);
        let kerb = false,
          grass = false;
        for (let w = 0; w < 4; w++) {
          const wheel = v.wheels[w]!;
          if (!wheel.grounded) continue;
          kerb ||= wheel.surface === 'kerb';
          grass ||= wheel.surface === 'grass';
        }
        if (kerb) kerbTicks++;
        if (grass) grassTicks++;
        if (e.kind === 'brake' && !brakingM && before >= 80 && v.speedKmh < 80) {
          const f = (before - 80) / (before - v.speedKmh);
          brakingM = s0 - eventS + (loc.s - s0) * f;
          brakingS = (i - eventTick + f) / 120;
        }
      }
      if (
        !Number.isFinite(loc.s + v.speedKmh + v.uprightDot + loc.lateral) ||
        v.tick !== i + 1 ||
        sim.getPoseRevision() ||
        !v.activeStaticColliders ||
        v.activeChunkCount > 9 ||
        v.uprightDot < 0.7 ||
        air > 120 ||
        loc.height < 0.3
      ) {
        status = 'physics';
        break;
      }
      if (v.totalCollisions) {
        status = 'collision';
        break;
      }
      if (clock.fault) {
        status = clock.fault;
        break;
      }
      const done = e.kind === 'brake' ? brakingM > 0 && v.speedKmh <= 65 : loc.s >= e.finish;
      const reached = done || loc.s >= e.finish;
      if (replay ? i === count - 1 && (count < timeout || reached) : reached) {
        status =
          eventTick < 0
            ? 'no-event'
            : e.kind === 'brake' && !brakingM
              ? 'no-brake'
              : e.kind === 'kerb' && (!kerbTicks || Math.abs(loc.lateral) > 1.25)
                ? 'no-return'
                : 'pass';
        break;
      }
    }
    const result = {
      ...condition,
      drive: spec.drivetrain.type,
      physics: PHYSICS_VERSION,
      pack: track.version,
      start: track.points[start]!.s,
      parts,
      status,
      eventTick,
      eventSpeed,
      eventS,
      brakingM,
      brakingS,
      ticks: v.tick,
      end: loc.s,
      exit: v.speedKmh,
      side: loc.lateral,
      kerbTicks,
      grassTicks,
      maxAir,
      limits: sim.limitCounts,
      worstSide,
      minClearance,
      totals: data.size ? data.totals() : null,
      section: data.size ? data.summary() : null,
      response: data.size ? data.summary(0, Math.min(180, data.size)) : null,
    };
    return { result, tape: { eventTick, inputs: inputs.subarray(0, v.tick * stride) } };
  } finally {
    sim.dispose();
  }
}
