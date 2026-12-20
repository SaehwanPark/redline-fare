import type * as THREE from 'three';
import { CitySimulation } from '../../src/core';
import { TrafficManager } from '../../src/traffic';
import { Cues } from '../../src/audio/cues';
import { CityOverlays } from '../../src/renderer/city-overlays';
import { ChaseCameraRig } from '../../src/renderer/camera-rig';
import { PerfStatsTracker } from '../../src/renderer/perf-stats';

TrafficManager.prototype.reset = () => undefined;
TrafficManager.prototype.step = () => undefined;
const spawn = CitySimulation.prototype.spawnCall;
const draw = CityOverlays.prototype.update;
const camera = ChaseCameraRig.prototype.update;
const cue = Cues.prototype.event;
const record = PerfStatsTracker.prototype.record;
let currentView: () => CityOverlays;
let pulses = 0,
  hitAt = -1,
  cameraKick = 0;
let id = '',
  x = 0,
  z = 0,
  peak = 0,
  backend = '',
  away = false,
  hits = 0,
  sounds = 0,
  night = 0;

CitySimulation.prototype.spawnCall = function (options) {
  const sim = this.sim;
  sim.eventBus.subscribe((e) => {
    if (e.type === 'collision' && e.targetId === id) hits++;
  });
  window.stagePole = (target, dark) => {
    id = target;
    const base = sim.layout.walls.find((w) => w.id === id)!;
    x = base.centerX;
    z = base.centerZ;
    hitAt = sim.getSnapshot().poles!.hitAt;
    hits = sounds = peak = pulses = cameraKick = 0;
    this.setTimeOfDay(dark ? 'late_night' : 'midday');
    window.watchPole(true);
  };
  window.watchPole = (watch) => {
    away = !watch;
    sim.teleportToPose(watch ? x : 2.4, watch ? z + 8 : -500, 0);
  };
  window.strikePole = () => {
    // Only the initial velocity is staged. The actual collision and all
    // follow-up positions come from the production fixed-step solver.
    const rig = sim['rig'];
    rig['chassisBody'].setLinvel({ x: 0, y: 0, z: -20 }, true);
    rig.snapshot.linearVelocity.z = -20;
  };
  window.readPole = () => read(this);
  return spawn.call(this, options);
};
CityOverlays.prototype.update = function (...args) {
  draw.apply(this, args);
  currentView ??= () => this;
  night = args[8] ?? 0;
};
ChaseCameraRig.prototype.update = function (...args) {
  camera.apply(this, args);
  const snapshot = args[0];
  const at = snapshot.poles!.hitAt;
  if (at !== hitAt) {
    hitAt = at;
    pulses++;
  }
  if (pulses && snapshot.simTimeSec - at < 0.22)
    cameraKick = Math.max(cameraKick, Math.abs(this.camera.position.y - this['currentPos'].y));
  if (away) {
    this.camera.position.set(2.4, 4, -491);
    this.camera.lookAt(2.4, 1, -503);
  } else {
    this.camera.position.set(x - 10, 4.3, z + 9.8);
    this.camera.lookAt(x - 0.9, 3.2, z - 0.6);
  }
};
Cues.prototype.event = function (e, now) {
  const before = this['nextImpact'];
  cue.call(this, e, now);
  if (e.type === 'collision' && e.targetId === id && this['nextImpact'] > before) sounds++;
};
PerfStatsTracker.prototype.record = function (...args) {
  const r = record.apply(this, args);
  peak = Math.max(peak, r.drawCalls);
  backend = r.backendName;
  return r;
};

function atBase(masts: THREE.InstancedMesh) {
  const values = masts.instanceMatrix.array;
  let upright: number | null = null;
  for (let i = 0; i < masts.count; i++) {
    const start = i * 16;
    if (Math.abs(values[start + 12]! - x) < 0.02 && Math.abs(values[start + 14]! - z) < 0.02)
      upright = values[start + 5]!;
  }
  return upright;
}

function read(city: CitySimulation) {
  const view = currentView();
  const v = city.getVehicleSnapshot();
  const signals = view['signals'];
  const layers = view['streetLights']!.layers;
  const signal = id.startsWith('signal');
  const masts = signal ? signals['poles'] : layers.at(-5)!.mesh;
  const upright = atBase(masts);
  // The shared kerb mesh immediately precedes the three lamp passes.
  const spill = view.group.children[
    view.group.children.indexOf(layers.at(-3)!.mesh) - 1
  ] as THREE.Mesh;
  const indices = spill.geometry.index!.array;
  let degenerate = 0;
  for (let i = 0; i < indices.length; i += 3)
    if (indices[i] === indices[i + 1] && indices[i] === indices[i + 2]) degenerate++;
  const s = signals['names']!['mesh'].geometry.drawRange;
  return {
    id,
    night,
    backend,
    peak,
    tick: v.tick,
    hits,
    sounds,
    pulses,
    cameraKick,
    away,
    speed: v.speedKmh,
    distance: v.position.z - z,
    broken: v.poles!.fallen.some((p) => p.id === id),
    upright,
    lights: signals['lights'].count,
    signs: s.count / 6,
    missing: signals['poles'].count - signals['lights'].count,
    attachments: layers.slice(-4).map((layer) => layer.mesh.count),
    lampParts: layers.slice(-4).filter((layer) => atBase(layer.mesh) !== null).length,
    degenerate,
  };
}

declare global {
  interface Window {
    stagePole: (target: string, dark: boolean) => void;
    watchPole: (watch: boolean) => void;
    strikePole: () => void;
    readPole: () => ReturnType<typeof read>;
  }
}
