import * as THREE from 'three';
import { render, h } from 'preact';
import { HeadlessSimulation } from '../../../src/core/simulation';
import { RendererController } from '../../../src/renderer';
import { mountainPreset } from '../../../src/shared/mountain-cars';
import { circuitLayout } from '../../../src/shared/circuit/track';
import { makeInput } from '../../headless/scenarios';
import { straight } from '../../legends/straight';
import { DriveMeter } from '../../../src/hud/DriveMeter';
import '../../../src/hud/styles.css';
import { preview, type Option } from './view';
import { pixels } from './pixels';

export type Model = 'r32' | 'nsx' | 'ae86' | 'idr';
export async function travel(id: Model, mode: Option) {
  const layout = circuitLayout(straight(), 80);
  const p = mountainPreset(id);
  const sim = await HeadlessSimulation.create({
    layout,
    seed: 71,
    presetId: p.id,
    drivingMode: 'Sport',
  });
  sim.loadPreset(p, true);
  sim.createCircuitField([{ preset: p, mode: 'Sport' }]).stage(0, 80, 0, 0);
  const v = sim.getSnapshot();
  const r = await RendererController.create(document.querySelector('#canvas-root')!, layout, p);
  r.reserveInstruments(true);
  r.setFarChase(mode !== 'near');
  const view = r['cameraRig'],
    camera = view.camera,
    vehicle = r['built'].vehicle;
  // Keep the physical plate and its outline but remove the model text.
  vehicle.plateMesh.material.map = null;
  const hud = document.querySelector('#hud-root')!;
  const gas = makeInput(1),
    brake = makeInput(0, 1),
    empty = new Float32Array(0);
  const pos = new THREE.Vector3(),
    q = new THREE.Quaternion();
  const trace: number[][] = [];
  const shifts: number[] = [];
  sim.eventBus.subscribe((e) => {
    if (e.type === 'shift') shifts.push(e.tick);
  });
  function step(input: typeof gas) {
    sim.step(input);
    trace.push([
      v.tick,
      v.position.x,
      v.position.y,
      v.position.z,
      v.speedKmh,
      v.gear,
      v.engineRpm,
      Number(v.brakingLightsOn),
    ]);
  }
  function advance(kmh: number) {
    let done = kmh === 0;
    if (done) {
      if (v.speedKmh !== 0) throw Error('Grid speed ' + v.speedKmh);
      for (let i = 0; i < 120; i++)
        view.update(v, pos.copy(v.position), q.copy(v.rotation), 1 / 60);
    }
    while (!done) {
      const input = kmh < 0 ? brake : gas;
      step(input);
      step(input);
      if (v.totalCollisions || v.tick > 9000) throw Error('Speed ' + v.speedKmh + ' at ' + v.tick);
      done = kmh < 0 ? v.speedKmh <= -kmh : v.speedKmh >= kmh - 0.42;
      if (!done) {
        r['road']!.update(v.position);
        pos.copy(v.position);
        q.copy(v.rotation);
        view.update(v, pos, q, 1 / 60);
      }
    }
    if (kmh >= 0 && Math.round(v.speedKmh) !== kmh) throw Error('Missing speed ' + v.speedKmh);
    r.renderFrame(v, 1, 1 / 60, 1000 / 60, 1, empty, empty, 0);
    preview(mode, camera, {
      p,
      v,
      vehicle,
      grade: 0,
      t: Math.min(1, v.speedKmh / 150),
      aspect: camera.aspect,
    });
    render(h(DriveMeter, { source: v, language: 'ko', kind: 'ct-speed' }), hud);
    const road = document.querySelector('.drive-meter')!.getBoundingClientRect().top;
    const { data, mask } = pixels(r, road);
    const eye = camera.position
      .clone()
      .sub(v.position)
      .applyQuaternion(q.copy(v.rotation).invert());
    return {
      data: {
        ...data,
        eye: eye.toArray(),
        degrees: camera.fov,
        kmh,
        speed: v.speedKmh,
        tick: v.tick,
        gear: v.gear,
        braking: v.brakingLightsOn,
      },
      mask,
    };
  }
  return {
    advance,
    finish() {
      r.dispose();
      sim.dispose();
      return { trace, shifts, backend: r['renderer'].backendName };
    },
  };
}
