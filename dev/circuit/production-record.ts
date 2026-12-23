import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { HeadlessSimulation } from '../../src/core/simulation';
import { circuitLayout, parseTrack } from '../../src/shared/circuit/track';
import { LapClock } from '../../src/shared/circuit/timing';
import { GhostRecorder, encodeGhost } from '../../src/shared/circuit/ghost';
import { type CourseId, recordKey, parseSetup } from '../../src/shared/circuit/setup';
import { DEFAULT_SETTINGS } from '../../src/shared/driver-settings';
import { DEFAULT_UPGRADE_LOADOUT, applyUpgradeLoadout } from '../../src/shared/upgrades';
import type { VehicleId } from '../../src/shared/presets';
import { Driver } from './driver';
import { DeviceInput } from './devices';

export type ReplayDevice = 'pad' | 'keyboard' | 'mouse';
const cars: Record<CourseId, VehicleId> = {
  gp: 'ff_compact',
  north: 'rr_classic',
  south: 'awd_hatch',
};
export async function recordInputs(
  id: CourseId,
  minimumSeconds: number,
  device: ReplayDevice,
  padTicks: 3 | 12 = 3,
  car: VehicleId = cars[id],
) {
  const track = parseTrack(JSON.parse(readFileSync('public/circuits/' + id + '.json', 'utf8')), id);
  const start = track.points.length - 36;
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, start),
    presetId: car,
    drivingMode: 'Sport',
    seed: 71,
  });
  try {
    sim.loadPreset(applyUpgradeLoadout(sim.getPreset(), DEFAULT_UPGRADE_LOADOUT).preset, true);
    const v = sim.getSnapshot(),
      driver = new Driver(track, sim.getPreset(), 71),
      c = new LapClock(track, start);
    const recorder = new GhostRecorder();
    const poses = createHash('sha256'),
      pose = new Float64Array(7);
    const keys = device === 'pad' ? null : new DeviceInput(device, sim.getPreset());
    const frameTicks = keys ? 2 : padTicks;
    const axes: number[] = [],
      laps: number[] = [];
    let ghost: Uint8Array | undefined;
    let digital = true;
    let extra = 0;
    while (extra < 360 / frameTicks) {
      const u = driver.drive(v, c.loc);
      if (extra > 0 && extra <= 1 + 180 / frameTicks) {
        u.throttle = 0;
        u.brake = 0.62;
      }
      if (!keys) {
        const axis = u.steer ? -Math.sign(u.steer) * (0.12 + 0.88 * Math.abs(u.steer)) : 0;
        u.steer =
          Math.abs(axis) <= 0.12 ? 0 : -Math.sign(axis) * ((Math.abs(axis) - 0.12) / (1 - 0.12));
        if (u.steer) digital = false;
        u.isDigitalSteer = digital;
        if (!u.steer && u.throttle <= 0.05 && u.brake <= 0.05) u.throttle = u.brake = 0;
        axes.push(axis, u.throttle, u.brake);
      }
      for (let i = 0; i < frameTicks; i++) {
        if (keys) {
          // Record raw buttons and relative pixels, never the filtered pedal or angle.
          keys.update(u, v);
          if (!i)
            axes.push(
              device === 'mouse' ? keys.movementX : u.steer,
              Number(keys.accelerate),
              u.brake,
            );
        }
        sim.step(u);
        const p = v.position,
          q = v.rotation;
        pose[0] = p.x;
        pose[1] = p.y;
        pose[2] = p.z;
        pose[3] = q.x;
        pose[4] = q.y;
        pose[5] = q.z;
        pose[6] = q.w;
        poses.update(pose);
        c.tick(v);
        const best = recorder.tick(v, c);
        if (best) ghost = encodeGhost(best);
        if (c.fault || v.totalCollisions || v.tick > 120 * (minimumSeconds + track.length / 8 + 10))
          throw Error('Invalid production tape ' + [id, v.tick, c.loc.s, c.fault]);
        if (v.tick === c.lastTick) laps.push(c.last);
      }
      if (c.valid && v.tick / 120 >= minimumSeconds) extra++;
    }
    assert(ghost && c.best && laps.length);
    const setup = parseSetup({ id, car });
    return {
      id,
      car,
      axes,
      laps,
      ghost,
      poses: poses.digest('hex'),
      ticks: v.tick,
      expected: c.best,
      key: recordKey(setup, track.version, {
        ...DEFAULT_SETTINGS,
        scheme: device === 'mouse' ? 'mouse_steer' : 'keyboard',
      }),
      seconds: v.tick / 120,
    };
  } finally {
    sim.dispose();
  }
}
