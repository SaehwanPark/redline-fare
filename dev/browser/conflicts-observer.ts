import { CitySimulation } from '../../src/core';
import { TrafficManager } from '../../src/traffic';
import { TrafficModels } from '../../src/renderer/traffic-models';
import { ChaseCameraRig } from '../../src/renderer/camera-rig';
import { PerfStatsTracker } from '../../src/renderer/perf-stats';
import { isolatedTraffic } from '../headless/traffic-fixture';

const spawn = CitySimulation.prototype.spawnCall;
const step = TrafficManager.prototype.step;
const update = TrafficModels.prototype.update;
const record = PerfStatsTracker.prototype.record;
let peak = 0,
  backend = '',
  signals = 0,
  brakes = 0,
  blink = false;
CitySimulation.prototype.spawnCall = function (options) {
  const { place, lane } = isolatedTraffic(this.traffic, this.roadGraph, 'ew_0_0_0_f');
  const npc = place(0, 'commuter', 15, 6);
  place(1, 'double_parked', 36, 0);
  const sim = this.sim;
  sim.teleportToPose(lane.startX, lane.startZ, lane.yawRad);
  let warning = -1,
    move = -1,
    brake = -1;
  this.traffic.step = function (dt, tick, t, rng, x, z, fx, fz, speed, stop) {
    this['spawnCheckAccumSec'] = 0;
    // Follow the actual bypass, then inject an oncoming trajectory in the new lane.
    if (tick >= 420) {
      x = lane.startX + 66 - (20 * (tick - 420)) / 120;
      z = lane.startZ - 3.6;
      fx = -1;
      fz = 0;
      speed = 20;
    }
    step.call(this, dt, tick, t, rng, x, z, fx, fz, speed, stop);
    if (warning < 0 && npc.blinker === 'left') warning = tick;
    if (move < 0 && npc.laneChangeProgress > 0) move = tick;
    if (tick >= 420 && brake < 0 && npc.brakeOn) brake = tick;
  };
  ChaseCameraRig.prototype.update = function () {
    this.camera.position.set(npc.worldX - 10, 2.1, npc.worldZ + 0.5);
    this.camera.lookAt(npc.worldX, 1, npc.worldZ);
  };
  window.readConflict = () => ({
    warning,
    move,
    brake,
    peak,
    backend,
    signals,
    brakes,
    blink,
    light: npc.brakeOn,
    indicator: npc.blinker,
    tick: sim.getSnapshot().tick,
  });
  return spawn.call(this, options);
};
TrafficModels.prototype.update = function (buffer, on, night) {
  update.call(this, buffer, on, night);
  signals = this['signals'].count;
  brakes = this['brakes'].count;
  blink = on;
};
PerfStatsTracker.prototype.record = function (...args) {
  const r = record.apply(this, args);
  peak = Math.max(peak, r.drawCalls);
  backend = r.backendName;
  return r;
};
declare global {
  interface Window {
    readConflict: () => {
      warning: number;
      move: number;
      brake: number;
      peak: number;
      backend: string;
      signals: number;
      brakes: number;
      blink: boolean;
      light: boolean;
      indicator: string;
      tick: number;
    };
  }
}
