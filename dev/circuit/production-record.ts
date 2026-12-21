import { readFileSync } from 'node:fs';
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

// A 40 Hz virtual pad. Replay only standard axes and triggers against the
// shipped build. No code is injected into the simulation, UI or persistence.
export const period = 25;
const cars: Record<CourseId, VehicleId> = {
  gp: 'ff_compact',
  north: 'rr_classic',
  south: 'awd_hatch',
};
export async function recordPad(id: CourseId, minimumSeconds: number) {
  const car = cars[id];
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
    const axes: number[] = [],
      laps: number[] = [];
    let ghost: Uint8Array | undefined;
    let digital = true;
    let extra = 0;
    while (extra < 120) {
      const u = driver.drive(v, c.loc);
      const axis = u.steer ? -Math.sign(u.steer) * (0.12 + 0.88 * Math.abs(u.steer)) : 0;
      u.steer =
        Math.abs(axis) <= 0.12 ? 0 : -Math.sign(axis) * ((Math.abs(axis) - 0.12) / (1 - 0.12));
      if (u.steer) digital = false;
      u.isDigitalSteer = digital;
      if (!u.steer && u.throttle <= 0.05 && u.brake <= 0.05) u.throttle = u.brake = 0;
      if (extra > 0 && extra <= 61) {
        u.throttle = 0;
        u.brake = 0.62;
      }
      axes.push(axis, u.throttle, u.brake);
      for (let i = 0; i < 3; i++) {
        sim.step(u);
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
      expected: c.best,
      key: recordKey(setup, track.version, DEFAULT_SETTINGS),
      seconds: v.tick / 120,
    };
  } finally {
    sim.dispose();
  }
}
