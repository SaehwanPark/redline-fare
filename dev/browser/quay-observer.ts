import { CitySimulation } from '../../src/core';
import { quayLight } from '../art/quay-light';
import { trace } from '../art/trace';
import { PerfStatsTracker } from '../../src/renderer/perf-stats';
import type { TimeOfDay } from '../../src/shared';

const hours = ['morning_rush', 'midday', 'evening_rush', 'late_night'] as const;
export const approaches = [
  ...hours.flatMap((stage) => [
    { id: 'dial-city-' + stage, x: 2.4, z: 225, yaw: 0, stage },
    { id: 'dial-old-' + stage, x: 520, z: 210, yaw: Math.PI, stage },
    { id: 'dial-court-' + stage, x: 520, z: 248, yaw: Math.PI, stage },
    { id: 'dial-door-' + stage, x: 515, z: 277, yaw: Math.PI, stage },
    { id: 'dial-gate-' + stage, x: 2.4, z: 46, yaw: 0, stage },
  ]),
  { id: 'stripe-broad', x: 2.4, z: 355, yaw: 0, stage: 'midday' },
  { id: 'stripe-rail', x: -217.3, z: -270, yaw: 0, stage: 'midday' },
  { id: 'stripe-night', x: -222.7, z: 269, yaw: Math.PI, stage: 'late_night' },
  { id: 'stripe-market', x: -263, z: 2.4, yaw: -Math.PI / 2, stage: 'evening_rush' },
  { id: 'stripe-crater', x: 0.9, z: 565, yaw: 0, stage: 'morning_rush' },
  { id: 'stripe-skew', x: -417.4, z: -375, yaw: 0, stage: 'evening_rush' },
  { id: 'stripe-cross', x: -222.7, z: 58, yaw: Math.PI, stage: 'evening_rush' },

  { id: 'mirror-dusk', x: -741.4473, z: -415.472, yaw: 0, stage: 'evening_rush' },
  { id: 'mirror-club', x: -813, z: -733, yaw: -Math.PI / 2, stage: 'midday' },
  { id: 'mirror-night', x: -813, z: -733, yaw: -Math.PI / 2, stage: 'late_night' },
  { id: 'mirror-sky', x: -741, z: -833.5, yaw: 0, stage: 'midday' },
  { id: 'mirror-span', x: -741, z: -833.5, yaw: 0, stage: 'late_night' },
  { id: 'mirror-station', x: -672, z: 41, yaw: Math.PI / 2, stage: 'late_night' },

  { id: 'museum-west', x: -619, z: -730, yaw: -Math.PI / 2, stage: 'midday' },
  { id: 'museum-east', x: -424, z: -718, yaw: Math.PI / 2, stage: 'late_night' },
  { id: 'museum-south', x: -510, z: -676, yaw: 0, stage: 'evening_rush' },
  { id: 'station-east', x: -838, z: 14, yaw: Math.PI / 2, stage: 'midday' },
  { id: 'station-front', x: -853, z: 0, yaw: Math.PI / 2, stage: 'midday' },
  { id: 'station-clock', x: -861, z: 0, yaw: Math.PI / 2, stage: 'late_night' },
  { id: 'station-east-night', x: -824, z: -10, yaw: Math.PI / 2, stage: 'late_night' },
  { id: 'station-south', x: -913, z: 116, yaw: 0, stage: 'evening_rush' },

  { id: 'river', x: -741.4473, z: -415.472, yaw: 0, stage: 'evening_rush' },
  { id: 'club', x: -626, z: -743, yaw: Math.PI / 2, stage: 'midday' },
  { id: 'lamps', x: -626, z: -730, yaw: Math.PI / 2, stage: 'late_night' },
  { id: 'arch', x: 264, z: -208.2, yaw: -Math.PI / 2, stage: 'midday' },
  { id: 'arch-night', x: 376, z: -211.8, yaw: Math.PI / 2, stage: 'late_night' },
] as const satisfies ReadonlyArray<{
  id: string;
  x: number;
  z: number;
  yaw: number;
  stage: TimeOfDay;
}>;

function watch() {
  const view = approaches.find((v) => v.id === new URLSearchParams(location.search).get('site'));
  if (!view) throw Error('Missing quay site');
  let snapshot: CitySimulation['getVehicleSnapshot'];
  const tick = trace(
    () => snapshot(),
    () => [],
  );
  const spawn = CitySimulation.prototype.spawnCall;
  const step = CitySimulation.prototype.step;
  const draw = PerfStatsTracker.prototype.record;
  let revision = 0,
    first = 0,
    calls = 0,
    backend = '';
  CitySimulation.prototype.spawnCall = function (...args) {
    if (!snapshot) {
      snapshot = this.getVehicleSnapshot.bind(this);
      this.sim.teleportToPose(view.x, view.z, view.yaw);
      this.setTimeOfDay(view.stage);
      this.setAutoCycleTime(false);
      revision = this.sim.getPoseRevision();
    }
    return spawn.apply(this, args);
  };
  CitySimulation.prototype.step = function (...args) {
    // A held key's assist follows axle load. After impact the two
    // vehicles no longer have the same speed. Replay the recorded
    // continuous pedal on the open bank for a second, matched run.
    if (window.quayPedal) {
      const index = snapshot().tick;
      const throttle = window.quayPedal[index];
      if (throttle === undefined || !Number.isFinite(throttle) || throttle < 0 || throttle > 1)
        throw Error('Invalid pedal at ' + index);
      args[0] = { ...args[0], throttle };
    }
    const r = step.apply(this, args);
    tick(args[0]);
    const v = snapshot();
    if (v.totalCollisions && !first) first = v.tick;
    if (this.sim.getPoseRevision() !== revision) throw Error('Unexpected reset');
    return r;
  };
  PerfStatsTracker.prototype.record = function (...args) {
    const r = draw.apply(this, args);
    if (r.drsScale !== 1 || window.devicePixelRatio !== 1) throw Error('Unexpected quay scale');
    calls = Math.max(calls, r.drawCalls);
    backend = r.backendName;
    return r;
  };
  return () => {
    const v = snapshot();
    return {
      tick: v.tick,
      position: { ...v.position },
      rotation: { ...v.rotation },
      speed: v.speedKmh,
      first,
      ...(view.id.startsWith('stripe-')
        ? { potholes: v.potholesHit, surface: v.dominantSurface }
        : {}),
      calls,
      backend,
    };
  };
}

declare global {
  interface Window {
    quay: ReturnType<typeof watch>;
    quayLight: ReturnType<typeof quayLight>;
    quayPedal?: number[];
  }
}

if (typeof window !== 'undefined') {
  window.quay = watch();
  window.quayLight = quayLight();
}
