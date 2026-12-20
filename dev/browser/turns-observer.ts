import { CitySimulation } from '../../src/core';
import { TrafficManager } from '../../src/traffic';
import { PerfStatsTracker } from '../../src/renderer/perf-stats';
import { radToDeg, yawFromQuat } from '../../src/shared';

// Isolate the road geometry and real keyboard adapter from moving obstacles.
TrafficManager.prototype.reset = () => undefined;
TrafficManager.prototype.step = () => undefined;
const spawn = CitySimulation.prototype.spawnCall;
const step = CitySimulation.prototype.step;
const record = PerfStatsTracker.prototype.record;
let peak = 0,
  backend = '',
  sidewalk = false;

CitySimulation.prototype.spawnCall = function (options) {
  window.readTurn = () => readTurn(this);
  this.sim.teleportToPose(2.4, 242, 0);
  return spawn.call(this, options);
};
CitySimulation.prototype.step = function (input, dt) {
  const result = step.call(this, input, dt);
  const { x, z } = this.getVehicleSnapshot().position;
  const yaw = yawFromQuat(this.getVehicleSnapshot().rotation);
  const { halfTrackM, frontAxleZM, rearAxleZM } = this.sim.getPreset();
  for (const along of [frontAxleZM, -rearAxleZM])
    for (const across of [halfTrackM, -halfTrackM]) {
      const wx = x - along * Math.sin(yaw) + across * Math.cos(yaw);
      const wz = z - along * Math.cos(yaw) - across * Math.sin(yaw);
      if (Math.abs(wx) > 7.8 && Math.abs(wz - 210) > 4.4) sidewalk = true;
    }
  return result;
};
PerfStatsTracker.prototype.record = function (...args) {
  const r = record.apply(this, args);
  peak = Math.max(peak, r.drawCalls);
  backend = r.backendName;
  return r;
};
function readTurn(city: CitySimulation) {
  const v = city.getVehicleSnapshot();
  return {
    tick: v.tick,
    x: v.position.x,
    z: v.position.z,
    speed: v.speedKmh,
    yaw: radToDeg(yawFromQuat(v.rotation)),
    contacts: v.totalCollisions,
    sidewalk,
    peak,
    backend,
  };
}
declare global {
  interface Window {
    readTurn: () => ReturnType<typeof readTurn>;
  }
}

// Observe the skid bus target inside the actual Web Audio update, before its 21 ms fade.
import { DriveSound } from '../../src/audio/drive-sound';
const soundUpdate = DriveSound.prototype.update;
const setTarget = AudioParam.prototype.setTargetAtTime;
let measuring = false;
let audible = false;
AudioParam.prototype.setTargetAtTime = function (value, when, tau) {
  if (measuring && tau === 0.021) audible = value > 0;
  return setTarget.call(this, value, when, tau);
};
DriveSound.prototype.update = function (v, now) {
  measuring = true;
  try {
    soundUpdate.call(this, v, now);
  } finally {
    measuring = false;
  }
};
window.readSkid = () => ({
  audio: audible,
  hud: !!document.querySelector('[data-skid]'),
  tick: window.readTurn().tick,
});
declare global {
  interface Window {
    readSkid: () => { audio: boolean; hud: boolean; tick: number };
  }
}
