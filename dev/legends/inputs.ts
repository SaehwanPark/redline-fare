import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { HeadlessSimulation } from '../../src/core/simulation';
import { GhostRecorder, encodeGhost } from '../../src/shared/circuit/ghost';
import { type Legend } from '../../src/shared/circuit/legends';
import { PracticeTimer, sections } from '../../src/shared/circuit/practice';
import {
  circuitPreset,
  circuitStart,
  parseSetup,
  recordKey,
  type CourseId,
} from '../../src/shared/circuit/setup';
import { LapClock } from '../../src/shared/circuit/timing';
import { circuitLayout } from '../../src/shared/circuit/track';
import { DEFAULT_SETTINGS } from '../../src/shared/driver-settings';
import index from '../../src/data/generated/circuit-index.json';
import { DeviceInput, type Device } from '../circuit/devices';
import { LimitDriver } from './driver';
import { readTrack } from './run';

export const hash = (bytes: Uint8Array | Float64Array) =>
  createHash('sha256').update(bytes).digest('hex');
export interface Run {
  id: CourseId;
  car: Legend;
  device: Device;
  laps: number;
  practice?: number;
  pace?: number;
}

// Only standard pad axes, key states, and relative mouse pixels cross into
// Chrome. Include the browser's dead zone round trip in the expected lap.
export async function recordControls({ id, car, device, laps, practice, pace = 0.8 }: Run) {
  const setup = parseSetup({ group: 'legends', legend: car, id, practice });
  const track = readTrack(id),
    spec = circuitPreset(setup);
  const section =
    practice === undefined ? null : new PracticeTimer(track, sections(id, index[id])[practice]!);
  const start = section?.start ?? circuitStart(setup, track);
  const c = new LapClock(track, start),
    recorder = new GhostRecorder();
  const key = recordKey(setup, track.version, {
    ...DEFAULT_SETTINGS,
    scheme: device === 'mouse' ? 'mouse_steer' : 'keyboard',
  });
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, start),
    presetId: spec.id,
    drivingMode: 'Sport',
    seed: 71,
  });
  const controls = new DeviceInput(device, spec),
    driver = new LimitDriver(track, spec, 731, pace);
  const axes: number[] = [],
    times: number[] = [],
    positions: number[] = [];
  let ghost = new Uint8Array(0),
    digital = true;
  try {
    sim.loadPreset(spec, true);
    if (section) sim.reset();
    const v = sim.getSnapshot();
    const maxTicks = 120 * (75 + (track.length * laps) / 12);
    while (section ? !section.done : c.valid < laps) {
      const u = driver.drive(v, c.loc);
      controls.update(u, v);
      if (device === 'analog') {
        const axis = u.steer ? -Math.sign(u.steer) * (0.12 + 0.88 * Math.abs(u.steer)) : 0;
        if (v.tick % 2 === 0) axes.push(axis, u.throttle, u.brake);
        u.steer =
          Math.abs(axis) <= 0.12 ? 0 : -Math.sign(axis) * ((Math.abs(axis) - 0.12) / (1 - 0.12));
        if (u.steer) digital = false;
        u.isDigitalSteer = digital;
        if (!u.steer && u.throttle <= 0.05 && u.brake <= 0.05) u.throttle = u.brake = 0;
      } else if (v.tick % 2 === 0) {
        axes.push(
          device === 'mouse' ? controls.movementX : u.steer,
          Number(controls.accelerate),
          u.brake,
        );
      }
      sim.step(u);
      c.tick(v);
      const p = v.position,
        q = v.rotation;
      positions.push(p.x, p.y, p.z, q.x, q.y, q.z, q.w);
      if (section) section.advance(v.tick, c.loc.s, v.speedKmh, c.fault);
      else {
        const best = recorder.tick(v, c);
        if (best) ghost = encodeGhost(best, key);
        if (c.lastTick === v.tick) times.push(c.last);
      }
      if (c.fault || c.lastFault || v.totalCollisions || v.tick > maxTicks)
        throw Error(
          'Invalid input tape ' +
            [id, car, device, practice, v.tick, c.loc.s, c.fault, c.lastFault],
        );
    }
    assert(
      !sim.limitCounts.speed &&
        !sim.limitCounts.vertical &&
        !v.track!.angularLimits &&
        !sim.getPoseRevision(),
    );
    assert(
      section
        ? section.done && !section.fault
        : c.best && ghost.length > 0 && times.length === laps,
    );
    return {
      id,
      car,
      device,
      key,
      axes,
      times,
      ghost,
      best: c.best,
      section: section
        ? {
            elapsed: section.elapsed,
            entry: section.entry,
            minimum: section.minimum,
            exit: section.exit,
          }
        : null,
      ticks: v.tick,
      poses: hash(Float64Array.from(positions)),
      input: hash(Float64Array.from(axes)),
    };
  } finally {
    sim.dispose();
  }
}
export type Controls = Awaited<ReturnType<typeof recordControls>>;
