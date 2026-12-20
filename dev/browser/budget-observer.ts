import { CitySimulation } from '../../src/core';
import { PerfStatsTracker } from '../../src/renderer/perf-stats';
import { drive } from '../headless/route-driver';

// Injected only in a separate local measurement build. Use the normal renderer,
// requestAnimationFrame clock and fixed-step loop. Include the cost of driving
// the car in the sample and never read the HUD's rolling average as a percentile.
const warmup = 8 * 120;
const duration = 180 * 120;
const fields = ['tick', 'frameMs', 'drawCalls', 'triangles', 'drs', 'physicsMs', 'x', 'z'];
const data = new Float64Array(fields.length * 180 * 500);
let offset = 0;
let chunks = 0;
let city: CitySimulation | undefined;
let backend = '';
let done = false;

function startRun(simulation: CitySimulation) {
  city = simulation;
  city.setTimeOfDay('evening_rush');
  city.setAutoCycleTime(false);
}

const step = CitySimulation.prototype.step;
CitySimulation.prototype.step = function (input, dt) {
  if (!city) startRun(this);
  const v = this.getVehicleSnapshot();
  if (v.tick < warmup || done) return step.call(this, input, dt);
  const phase = this.dispatch.getPhase();
  if (phase === 'offered') this.acceptOffer();
  if (phase === 'settled' || phase === 'idle') this.spawnCall({ autoAccept: true });
  const { currentChunkCx, currentChunkCz } = v;
  step.call(this, drive(this), dt);
  if (v.currentChunkCx !== currentChunkCx || v.currentChunkCz !== currentChunkCz) chunks++;
};

const record = PerfStatsTracker.prototype.record;
PerfStatsTracker.prototype.record = function (ms, physics, calls, triangles, drs, name) {
  const stats = record.call(this, ms, physics, calls, triangles, drs, name);
  const v = city?.getVehicleSnapshot();
  if (!v || v.tick <= warmup || done) return stats;
  if (offset + fields.length > data.length) throw Error('Frame buffer exhausted');
  data[offset++] = v.tick;
  data[offset++] = ms;
  data[offset++] = calls;
  data[offset++] = triangles;
  data[offset++] = drs;
  data[offset++] = physics;
  data[offset++] = v.position.x;
  data[offset++] = v.position.z;
  backend = name;
  done = v.tick >= warmup + duration;
  return stats;
};

function readDriveBudget() {
  if (!done || !city) return null;
  return {
    fields,
    data: Array.from(data.subarray(0, offset)),
    backend,
    chunks,
    trips: city.getProgression().completedCalls,
    poseChanges: city.sim.getPoseRevision(),
    stage: city.traffic.getTimeOfDay(),
  };
}

declare global {
  interface Window {
    readDriveBudget: typeof readDriveBudget;
  }
}
window.readDriveBudget = readDriveBudget;
