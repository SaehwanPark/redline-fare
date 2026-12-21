import { behindBuilding } from '../blocked-car';
import { Vector3 } from 'three';
import { TrafficManager } from '../../src/traffic';
import { CitySimulation } from '../../src/core';
import { SeededRng } from '../../src/shared/math';
import { ChaseCameraRig } from '../../src/renderer/camera-rig';
import { PerfStatsTracker } from '../../src/renderer/perf-stats';
import { TrafficModels } from '../../src/renderer/traffic-models';

const spawn = CitySimulation.prototype.spawnCall;
const record = PerfStatsTracker.prototype.record;
const update = TrafficModels.prototype.update;
const cameraUpdate = ChaseCameraRig.prototype.update;
let peak = 0,
  backend = '',
  instances = 0,
  yaw = 0,
  look = 0;
let camera: ChaseCameraRig['camera'];
const moving = location.search.includes('pan');
ChaseCameraRig.prototype.update = function (v, p, q, dt) {
  camera = this.camera;
  cameraUpdate.call(
    this,
    { ...v, freelookYaw: look },
    p,
    q.clone().setFromAxisAngle(new Vector3(0, 1, 0), yaw),
    dt,
  );
};
TrafficModels.prototype.update = function (buffer, on, night) {
  update.call(this, buffer, on, night);
  instances = this.bodyCount;
  if (
    instances !== buffer.count ||
    instances !== this['shadows'].count ||
    instances * 4 !== this['wheels'].count
  )
    throw Error('Incomplete traffic batch');
};
PerfStatsTracker.prototype.record = function (...args) {
  const r = record.apply(this, args);
  peak = Math.max(peak, r.drawCalls);
  backend = r.backendName;
  return r;
};
function install(city: CitySimulation) {
  const traffic = new TrafficManager(city.roadGraph, city.sim.eventBus);
  city.syncNpcRenderBuffer = () => {
    traffic.writeRenderBuffer(city.npcRenderBuffer);
    return city.npcRenderBuffer;
  };
  const rng = new SeededRng(1);
  const x = 2.4,
    z = 160;
  city.sim.teleportToPose(x, z, 0);
  traffic.reset(rng, 'evening_rush', x, z);
  const pool = traffic['npcs'];
  const previous = pool.map((n) => ({ ...n }));
  const changes: {
    tick: number;
    id: number;
    reason: string;
    x: number;
    z: number;
    generation: number;
  }[] = [];
  let tick = 0,
    maxStep = 0;
  city.step = function (input, dt = 1 / 120) {
    city.sim.step(input, dt);
    tick++;
    if (moving) {
      if (tick === 1) traffic.setTimeOfDay('late_night');
      yaw = (Math.min(1, Math.max(0, (tick - 480) / 240)) * Math.PI) / 2;
      look =
        tick < 960 ? 0 : tick < 1440 ? 1.65 : tick < 2160 ? Math.sin((tick - 1440) / 65) * 1.5 : 0;
    }
    traffic.step(
      dt,
      tick,
      tick / 120,
      rng,
      x,
      z,
      -Math.sin(yaw),
      -Math.cos(yaw),
      0,
      false,
      0,
      0,
      2.3,
      0.92,
      look,
    );
    for (const n of pool) {
      const p = previous[n.id]!;
      if (n.active !== p.active || (n.active && n.generation !== p.generation)) {
        const pos = n.active ? n : p;
        changes.push({
          tick,
          id: n.id,
          reason: n.active ? 'spawn' : (n.retiredFor ?? 'removed'),
          x: pos.worldX,
          z: pos.worldZ,
          generation: pos.generation,
        });
      } else if (n.active)
        maxStep = Math.max(maxStep, Math.hypot(n.worldX - p.worldX, n.worldZ - p.worldZ));
      Object.assign(p, n);
    }
  };
  function project(x: number, z: number) {
    const v = new Vector3(x, 0.8, z).project(camera);
    return {
      u: (1 + v.x) * 480,
      v: (1 - v.y) * 270,
      visible: Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)) <= 1,
    };
  }
  return () => {
    const projected = changes.splice(0).map((c) => {
      const projection = project(c.x, c.z);
      const blocked = projection.visible && behindBuilding(camera.position, c.x, c.z);
      return {
        ...c,
        ...projection,
        inFrame: projection.visible,
        blocked,
        visible: projection.visible && !blocked,
      };
    });
    return {
      tick,
      backend,
      peak,
      instances,
      active: traffic.getSummary().activeNpcCount,
      maxStep,
      projected,
      eye: camera.position.toArray(),
      direction: camera.getWorldDirection(new Vector3()).toArray(),
      target: project(12.54446, 69.10375),
    };
  };
}
declare global {
  interface Window {
    readContinuity: ReturnType<typeof install>;
  }
}
CitySimulation.prototype.spawnCall = function (options) {
  window.readContinuity = install(this);
  return spawn.call(this, options);
};
