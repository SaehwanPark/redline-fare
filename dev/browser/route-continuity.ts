import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { Quaternion, Vector3 } from 'three';
import { CitySimulation } from '../../src/core';
import { PHILLY_CITY_PACK, PHILLY_GRAPH, PHILLY_WORLD_LAYOUT } from '../../src/data/philly-city';
import { ChaseCameraRig } from '../../src/renderer/camera-rig';
import { VEHICLE_PRESET_ORDER, type VehicleId } from '../../src/shared';
import { MAX_NPC_SLOTS } from '../../src/shared/phase2-types';
import { makePilot } from '../headless/route-driver';
import { behindBuilding } from '../blocked-car';
import type { Example } from './occlusion-observer';

// Project the centre, corners and side midpoints before and after each
// change. Keep projected and truly visible counts separate.
type Car = CitySimulation['traffic']['npcs'][number];
const point = new Vector3();
function inFrame(car: Car, rig: ChaseCameraRig) {
  const c = Math.cos(car.yawRad),
    s = Math.sin(car.yawRad);
  for (const a of [-0.5, 0, 0.5]) {
    for (const b of [-0.5, 0, 0.5]) {
      const x = car.worldX + c * a * car.widthM + s * b * car.lengthM;
      const z = car.worldZ - s * a * car.widthM + c * b * car.lengthM;
      point.set(x, car.worldY, z).project(rig.camera);
      if (Math.max(Math.abs(point.x), Math.abs(point.y), Math.abs(point.z)) <= 1) return true;
    }
  }
  return false;
}

const OUTSIDE = 0,
  HIDDEN = 1,
  VISIBLE = 2;
function visibility(car: Car, cameras: ChaseCameraRig[]) {
  let projected = false;
  for (const rig of cameras) {
    if (!inFrame(car, rig)) continue;
    projected = true;
    if (!behindBuilding(rig.camera.position, car.worldX, car.worldZ)) return VISIBLE;
  }
  return projected ? HIDDEN : OUTSIDE;
}

async function checkRoute(presetId: VehicleId, seed: number, examples: Example[]) {
  const city = await CitySimulation.create({
    layout: PHILLY_WORLD_LAYOUT,
    roadGraph: PHILLY_GRAPH,
    cityPack: PHILLY_CITY_PACK,
    presetId,
    seed,
    drivingMode: 'Comfort',
    timeOfDay: 'evening_rush',
    autoTroubles: true,
    autoCycleTime: true,
  });
  const drive = makePilot([]);
  const v = city.getVehicleSnapshot();
  const position = new Vector3(),
    rotation = new Quaternion();
  const cameras = [16 / 9, 21 / 9].map((aspect) => new ChaseCameraRig(aspect));
  const pool = city.traffic['npcs'];
  const last = pool.map((n) => ({ ...n }));
  const changes: { tick: number; car: Car; added: boolean }[] = [];
  const failures: { tick: number; id: number; reason: string }[] = [];
  let occluded = 0,
    retiredBehindBuilding = 0,
    added = 0,
    removed = 0,
    largestStepM = 0,
    peak = 0;
  try {
    for (const rig of cameras) {
      rig.resetToSnapshot(v);
      rig.camera.updateMatrixWorld();
    }
    for (let tick = 1; tick <= 120 * 300; tick++) {
      const phase = city.dispatch.getPhase();
      if (phase === 'settled' || phase === 'idle') city.spawnCall({ autoAccept: true });
      if (phase === 'offered') city.acceptOffer();
      const frame = drive(city);
      const t = (tick / 120) % 25;
      frame.freelookYaw =
        t > 16 && t < 19 ? 1.65 : t > 20 && t < 24 ? 1.55 * Math.sin((t - 20) * 2.1) : 0;
      city.step(frame);
      let count = 0;
      for (const n of pool) {
        const prev = last[n.id]!;
        if (n.active) count++;
        if (n.active !== prev.active || (n.active && n.generation !== prev.generation)) {
          // A single tick can retire the old vehicle and refill the slot.
          if (prev.active) changes.push({ tick, car: { ...prev }, added: false });
          if (n.active) changes.push({ tick, car: { ...n }, added: true });
        } else if (n.active) {
          const d = Math.hypot(n.worldX - prev.worldX, n.worldZ - prev.worldZ);
          largestStepM = Math.max(largestStepM, d);
          if (d >= 0.5) failures.push({ tick, id: n.id, reason: 'jump' });
        }
        prev.active = n.active;
        prev.generation = n.generation;
        prev.worldX = n.worldX;
        prev.worldY = n.worldY;
        prev.worldZ = n.worldZ;
        prev.yawRad = n.yawRad;
        prev.widthM = n.widthM;
        prev.lengthM = n.lengthM;
      }
      assert.equal(city.syncNpcRenderBuffer().count, count);
      peak = Math.max(peak, count);
      if (tick % 2) continue;
      const before = changes.map((e) => visibility(e.car, cameras));
      position.copy(v.position);
      rotation.copy(v.rotation);
      for (const rig of cameras) {
        rig.update(v, position, rotation, 1 / 60);
        rig.camera.updateMatrixWorld();
      }
      for (const [i, event] of changes.entries()) {
        if (event.added) added++;
        else removed++;
        const state = Math.max(before[i]!, visibility(event.car, cameras));
        if (state === HIDDEN) {
          if (event.added) occluded++;
          else retiredBehindBuilding++;
          const camera = cameras[0]!.camera;
          const n = event.car;
          point.set(n.worldX, n.worldY, n.worldZ).project(camera);
          if (Math.max(Math.abs(point.x), Math.abs(point.y)) < 0.8 && point.z > 0 && point.z < 1) {
            examples.push({
              added: event.added,
              tick: event.tick,
              seed,
              presetId,
              x: v.position.x,
              z: v.position.z,
              rotation: { ...v.rotation },
              nx: n.worldX,
              ny: n.worldY,
              nz: n.worldZ,
              length: n.lengthM,
              width: n.widthM,
              height: n.heightM,
              yaw: n.yawRad,
              eye: camera.position.toArray(),
              q: camera.quaternion.toArray(),
              fov: camera.fov,
              dist: Math.hypot(n.worldX - v.position.x, n.worldZ - v.position.z),
            });
          }
        } else if (state !== OUTSIDE)
          failures.push({
            tick: event.tick,
            id: event.car.id,
            reason: event.added ? 'spawn' : 'retire',
          });
      }
      changes.length = 0;
    }
    return {
      presetId,
      seed,
      added,
      removed,
      occluded,
      retiredBehindBuilding,
      largestStepM,
      peak,
      failures,
    };
  } finally {
    city.dispose();
  }
}

// This optional sweep uses camera maths at 60 Hz. Only the separate Chrome
// scenes measure pixels, actual draw calls, and the renderer's instance count.
export async function checkRoutes() {
  const rows = [];
  const examples: Example[] = [];
  for (const preset of VEHICLE_PRESET_ORDER) {
    for (const seed of [1, 20261219, 0, 1337, 4294967295, 99999, 20261220, 23])
      rows.push(await checkRoute(preset, seed, examples));
  }
  mkdirSync('artifacts/browser', { recursive: true });
  writeFileSync('artifacts/browser/route-continuity.json', JSON.stringify(rows, null, 2));
  examples.sort((a, b) => a.dist - b.dist);
  const picks = [true, false].flatMap((added) =>
    examples.filter((e) => e.added === added).slice(0, 8),
  );
  assert.equal(picks.length, 16);
  writeFileSync('artifacts/browser/blocked-examples.json', JSON.stringify(picks, null, 2));
  const failed = rows.filter((r) => r.peak > MAX_NPC_SLOTS || r.failures.length);
  console.log('Camera routes', rows.length, 'failures', failed);
  assert.equal(failed.length, 0);
}
