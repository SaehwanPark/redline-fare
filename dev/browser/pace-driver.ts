import { HeadlessSimulation } from '../../src/core';
import { PHILLY_GRAPH, PHILLY_WORLD_LAYOUT } from '../../src/data/philly-city';
import { FIXED_DT } from '../../src/shared';
import { makeInput } from '../headless/scenarios';

export const clips = ['broad', 'parkway', '40', '80', '120'] as const;
export type PaceClip = (typeof clips)[number];

export function segment(clip: PaceClip) {
  if (clip === 'parkway') {
    const avenue = PHILLY_GRAPH.edges.find(
      (edge) => edge.streetName === 'Benjamin Franklin Pkwy' && edge.startX < -600 && edge.dirX > 0,
    );
    if (!avenue) throw Error('Parkway segment missing');
    return {
      x: avenue.startX + avenue.rightX * 5.8,
      z: avenue.startZ + avenue.rightZ * 5.8,
      yaw: avenue.yawRad,
      runIn: 94.05,
      speed: 60,
      frames: 480,
    };
  }
  return clip === 'broad'
    ? { x: 2.4, z: 365, yaw: 0, runIn: 94.05, speed: 60, frames: 480 }
    : { x: 2.4, z: 812, yaw: 0, runIn: 312.03, speed: Number(clip), frames: 600 };
}

/** After one initial placement the driver only controls the pedals. The
 * integrator learns the throttle for a target speed on a straight road. */
export async function createPaceDriver(clip: PaceClip) {
  const path = segment(clip);
  const sim = await HeadlessSimulation.create({
    layout: PHILLY_WORLD_LAYOUT,
    presetId: 'ff_compact',
    seed: 20261219,
    drivingMode: 'Comfort',
  });
  sim.teleportToPose(path.x, path.z, path.yaw);
  const revision = sim.getPoseRevision();
  const v = sim.getSnapshot();
  const cos = Math.cos(path.yaw),
    sin = Math.sin(path.yaw);
  const distance = () => -(v.position.x - path.x) * sin - (v.position.z - path.z) * cos;
  const lateral = () => (v.position.x - path.x) * cos - (v.position.z - path.z) * sin;
  let trim = 0.3;
  const input = { ...makeInput(0, 0, 0, 0, false) };
  function step() {
    const error = path.speed / 3.6 - v.speedMs;
    if (Math.abs(error) < 0.9) trim = Math.min(1, Math.max(0, trim + 0.9 * error * FIXED_DT));
    input.throttle = Math.min(1, Math.max(0, trim + error));
    sim.step(input);
    if (v.totalCollisions || v.destructiblesHit || revision !== sim.getPoseRevision())
      throw Error('Impact or pose correction');
  }
  // Start the camera well before the recorded segment. Same two physics
  // ticks between samples regardless of the wall time spent encoding video.
  function prepare(warmFrame?: () => void) {
    while (distance() < path.runIn) {
      if (v.tick > 6000) throw Error('Run-in timed out');
      step();
      if (distance() > path.runIn - 25 && v.tick % 2 === 0) warmFrame?.();
    }
  }
  function next() {
    step();
    step();
    if (
      Math.abs(v.speedKmh - path.speed) > 0.06 ||
      Math.abs(lateral()) > 0.05 ||
      v.dominantSurface !== 'asphalt' ||
      !Number.isFinite(distance())
    )
      throw Error(
        JSON.stringify({
          clip,
          tick: v.tick,
          speed: v.speedKmh,
          lateral: lateral(),
          surface: v.dominantSurface,
        }),
      );
    return {
      tick: v.tick,
      kmh: v.speedKmh,
      x: v.position.x,
      z: v.position.z,
      travel: distance(),
      lateral: lateral(),
    };
  }
  return { path, sim, prepare, next };
}
