import * as T from 'three';
import type { TimeOfDay } from '../../../src/shared/phase2-types';
import { mountainPreset } from '../../../src/shared/mountain-cars';
import { circuitLayout, TrackPosition } from '../../../src/shared/circuit/track';
import { HeadlessSimulation } from '../../../src/core/simulation';
import { RendererController } from '../../../src/renderer';
import { makeInput } from '../../headless/scenarios';
import { straight } from '../../legends/straight';
import { ensure, until } from '../load/check';
import { matte } from './matte';
import { glaze } from './glaze';
import '../../../src/hud/styles.css';

export type Sample = 'r32' | 'nsx';
export async function bench(id: Sample, stage: TimeOfDay, style: string, reverse = false) {
  const presets = [mountainPreset(id), mountainPreset(id === 'r32' ? 'nsx' : 'r32')];
  const p = presets[0]!;
  const track = straight(false, 5);
  const index = reverse ? 1180 : 80;
  const layout = circuitLayout(track, index);
  const sim = await HeadlessSimulation.create({
    layout,
    seed: 71,
    presetId: p.id,
    drivingMode: 'Sport',
  });
  sim.loadPreset(p, true);
  const field = sim.createCircuitField(presets.map((preset) => ({ preset, mode: 'Sport' })));
  const cars = presets.map((spec, i) => {
    field.stage(i, index + 2 * i, 0, 16.6666667);
    const state = field.snapshots[i]!;
    const loc = new TrackPosition(track, index + 2 * i);
    loc.update(state.position);
    return { spec, state, loc };
  });
  const v = cars[0]!.state,
    lead = cars[1]!.state;
  const r = await RendererController.create(document.querySelector('#canvas-root')!, layout, p);
  r.setGraphics('quality');
  r.circuitTime = stage;
  r.reserveInstruments(false);
  const { vehicle, scene } = r['built'],
    target = r['renderer'],
    rig = r['cameraRig'],
    slot = r['media'];
  await r.showField(cars);
  const rival = r['rivals'][0]!;
  await until(() => !slot['pending'], 'driver');
  ensure(slot.current?.id === id, 'driver media');
  const saved = vehicle.plateMesh.material.map;
  vehicle.plateMesh.material.map = null;
  vehicle.plateMesh.material.color.setHex(0xaba99f);
  if (style === 'matte') matte(vehicle);
  if (style === 'glaze') glaze(vehicle);
  r.resetVisuals(v);
  const empty = new Float32Array(0);
  const cv = document.createElement('canvas');
  cv.width = innerWidth;
  cv.height = innerHeight;
  const ctx = cv.getContext('2d')!;
  const trace: number[][] = [];
  function paint(camera = rig.camera, png = false) {
    target.render(scene, camera);
    ctx.drawImage(target.domElement, 0, 0, cv.width, cv.height);
    return cv.toDataURL(png ? 'image/png' : 'image/jpeg', 0.96).split(',')[1]!;
  }
  function frame() {
    r.renderFrame(v, 1, 1 / 60, 1000 / 60, 1, empty, empty, 0);
  }
  function advance(brake = false) {
    field.step([makeInput(0), makeInput(0, brake ? 1 : 0)]);
    for (const car of cars) {
      const s = car.state;
      car.loc.update(s.position);
      ensure(!s.totalCollisions, 'unexpected collision');
      trace.push([
        s.tick,
        s.position.x,
        s.position.y,
        s.position.z,
        s.speedKmh,
        s.gear,
        +s.brakingLightsOn,
      ]);
    }
  }
  function distance() {
    return Math.hypot(v.position.x - lead.position.x, v.position.z - lead.position.z);
  }
  function angle(x: number, y: number, z: number, at = v) {
    const a = new T.PerspectiveCamera(30, innerWidth / innerHeight, 0.03, 1000);
    a.position.set(x, y, z).applyQuaternion(at.rotation).add(at.position);
    a.lookAt(new T.Vector3().copy(at.position).add(new T.Vector3(0, 0.12, 0)));
    return paint(a);
  }
  async function study() {
    ensure(distance() === 10, 'spacing');
    frame();
    const side = angle(6.35, 0.96, 3.2);
    const rear = angle(-4.57, 1.23, 5.57);
    const front = angle(-4.55, 1.09, -5.66);
    const chase = paint();
    await r.view.select('cockpit', 64);
    frame();
    const inside = paint();
    return { side, rear, front, chase, inside };
  }
  return {
    study,
    preflight() {
      frame();
      advance();
      return { name: rival.car.spec.name, spacing: distance(), trace };
    },
    close() {
      vehicle.plateMesh.material.map = saved;
      r.dispose();
      sim.dispose();
    },
  };
}
