import { CitySimulation } from '../../src/core';
import { DrsController } from '../../src/renderer/create-renderer';
import { PerfStatsTracker } from '../../src/renderer/perf-stats';
import { drive } from '../headless/route-driver';

// Injected only in a separate local measurement build. Use the normal renderer,
// requestAnimationFrame clock and fixed-step loop. Include the cost of driving
// the car in the sample and never read the HUD's rolling average as a percentile.
const warmup = 8 * 120;
// Keep the original three-minute window and measure through the first
// settlement too. The same rush-hour control run now settles after 197 s.
const seconds = 210;
const duration = seconds * 120;
let firstSettlementTick = 0;
const fields = [
  'tick',
  'frameMs',
  'drawCalls',
  'triangles',
  'drs',
  'physicsMs',
  'x',
  'z',
  'heapMiB',
];
const data = new Float64Array(fields.length * seconds * 500);
let offset = 0;
let chunks = 0;
let city: CitySimulation | undefined;
let backend = '';
let done = false;

// Only the DRS controller receives the extra load signal. Physics, rendering
// and every frame-time sample still use the actual animation timestamps.
const exercise = location.hash === '#drs';
if (exercise) {
  const update = DrsController.prototype.update;
  DrsController.prototype.update = function (ms, dt, renderer, dpr) {
    const tick = city?.getVehicleSnapshot().tick ?? 0;
    const loaded = tick > warmup + 6 * 120 && tick <= warmup + 150 * 120;
    return update.call(this, loaded ? Math.max(ms, 30) : ms, dt, renderer, dpr);
  };
}

function dimensions(scale: number) {
  const surface = document.querySelector<HTMLCanvasElement>('#canvas-root canvas')!;
  const hud = document.querySelector<HTMLElement>('#hud-root')!;
  const speed = hud.querySelector<HTMLElement>('.hud-speed')!;
  const map = hud.querySelector<HTMLCanvasElement>('.hud-minimap canvas')!;
  return {
    scale: Math.round(100 * scale),
    dpr: devicePixelRatio,
    width: surface.width,
    height: surface.height,
    cssWidth: surface.clientWidth,
    cssHeight: surface.clientHeight,
    hudWidth: hud.clientWidth,
    hudHeight: hud.clientHeight,
    speedFont: getComputedStyle(speed).fontSize,
    mapWidth: map.width,
    mapHeight: map.height,
    mapBox: map.clientWidth,
  };
}

const sizes: ReturnType<typeof dimensions>[] = [];
let previousScale = 0;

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
  if (phase === 'settled' && !firstSettlementTick) firstSettlementTick = v.tick;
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
  if (exercise && previousScale !== drs) {
    sizes.push(dimensions(drs));
    previousScale = drs;
  }
  data[offset++] = v.tick;
  data[offset++] = ms;
  data[offset++] = calls;
  data[offset++] = triangles;
  data[offset++] = drs;
  data[offset++] = physics;
  data[offset++] = v.position.x;
  data[offset++] = v.position.z;
  data[offset++] = stats.jsHeapMb ?? -1;
  backend = name;
  done = v.tick >= warmup + duration;
  return stats;
};

function readDriveBudget() {
  if (!done || !city) return null;
  return {
    fields,
    exercise,
    sizes,
    data: Array.from(data.subarray(0, offset)),
    backend,
    chunks,
    firstSettlementTick,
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
