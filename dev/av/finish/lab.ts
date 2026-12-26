import { install } from './install';
import * as T from 'three';
import type { TimeOfDay } from '../../../src/shared/phase2-types';
import { mountainPreset } from '../../../src/shared/mountain-cars';
import { circuitLayout, TrackPosition } from '../../../src/shared/circuit/track';
import { HeadlessSimulation } from '../../../src/core/simulation';
import { RendererController } from '../../../src/renderer';
import { makeInput } from '../../headless/scenarios';
import { straight } from '../../legends/straight';
import { ensure, until, tick } from '../load/check';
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
  const extra = ['rig', 'bones'].includes(style) ? await install(r, style) : undefined;
  if (extra || style === 'matte') matte(vehicle);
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
    extra?.update();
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
  const { wheelRadius } = await import('../../../src/shared/presets');
  const { rearIntensity } = await import('../../../src/renderer/vehicle-rig');
  async function follow() {
    const art = extra?.vehicle;
    const photos: Record<string, string> = {};
    const phases: {
      name: string;
      x: number;
      y: number;
      lights: (number[] | null)[];
      tick: number;
      braking: boolean;
      value: number;
      spacing: number;
      touches: number[] | undefined;
    }[] = [];
    async function snapshot(name: string) {
      await tick();
      frame();
      const braking = lead.brakingLightsOn;
      const expected = rearIntensity(braking, r['glow']);
      const old = rival['braking'];
      const value = art?.brakeMat.emissiveIntensity ?? old.value;
      if (art) ensure(expected === value, 'misrouted brake signal');
      const q = new T.Vector3().copy(lead.position).project(rig.camera);
      const x = Math.round(cv.width * (1 + q.x) * 0.5),
        y = Math.round(cv.height * (1 - q.y) * 0.5);
      function extract(tag: string) {
        photos[name + tag] = paint(rig.camera, true);
      }
      await tick();
      extract('');
      if (art) art.brakeMat.emissiveIntensity = rearIntensity(!braking, r['glow']);
      else old.value = braking ? 0.28 : 2.8;
      await tick();
      extract('-control');
      if (art) art.brakeMat.emissiveIntensity = value;
      else old.value = value;
      const touches = art?.wheelPivots.map(
        (p, i) => p.getWorldPosition(new T.Vector3()).y - wheelRadius(rival.car.spec, i),
      );
      const lights = ['L', 'R'].map((k) => {
        const part = art?.bodyTiltGroup.getObjectByName('Brake_' + k);
        if (!part) return null;
        const pt = new T.Box3().setFromObject(part).getCenter(new T.Vector3()).project(rig.camera);
        return [cv.width * (1 + pt.x) * 0.5, cv.height * (1 - pt.y) * 0.5];
      });
      phases.push({
        name,
        x,
        y,
        lights,
        tick: lead.tick,
        braking,
        value,
        spacing: distance(),
        touches,
      });
    }
    ensure(distance() === 10, 'spacing');
    await snapshot('before');
    photos.side = angle(6.35, 0.96, 3.2, lead);
    photos.rear = angle(-4.57, 1.23, 5.57, lead);
    while (!lead.brakingLightsOn && lead.tick < 24) advance(true);
    ensure(lead.brakingLightsOn, 'no onset');
    await snapshot('on');
    for (let i = 0; i < 6; i++) advance(true);
    while (lead.brakingLightsOn && lead.tick < 48) advance();
    ensure(!lead.brakingLightsOn, 'no release');
    await snapshot('off');
    await r.view.select('cockpit', 64);
    frame();
    photos.inside = paint();
    return { photos, meta: { trace, phases, backend: target.backendName } };
  }
  return {
    follow,
    study,
    preflight() {
      frame();
      advance();
      return { name: rival.car.spec.name, spacing: distance(), trace };
    },
    close() {
      vehicle.plateMesh.material.map = saved;
      extra?.dispose();
      r.dispose();
      sim.dispose();
    },
  };
}
