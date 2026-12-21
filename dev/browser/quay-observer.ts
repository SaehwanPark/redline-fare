import { CitySimulation } from '../../src/core';
import { PerfStatsTracker } from '../../src/renderer/perf-stats';
import type { TimeOfDay } from '../../src/shared';

export const approaches = [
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
    const r = step.apply(this, args);
    const v = snapshot();
    if (v.totalCollisions && !first) first = v.tick;
    if (this.sim.getPoseRevision() !== revision) throw Error('Unexpected reset');
    return r;
  };
  PerfStatsTracker.prototype.record = function (...args) {
    const r = draw.apply(this, args);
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
      calls,
      backend,
    };
  };
}

declare global {
  interface Window {
    quay: ReturnType<typeof watch>;
  }
}

if (typeof window !== 'undefined') window.quay = watch();
