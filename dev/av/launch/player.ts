import { render, h } from 'preact';
import * as THREE from 'three';
import { HeadlessSimulation } from '../../../src/core/simulation';
import { RendererController } from '../../../src/renderer';
import { mountainPreset } from '../../../src/shared/mountain-cars';
import { circuitLayout } from '../../../src/shared/circuit/track';
import { straight } from '../../legends/straight';
import { DriveMeter } from '../../../src/hud/DriveMeter';
import { pixels } from '../chase/pixels';
import { arc } from './arc';
import { anchor } from './anchor';
import { slide } from './slide';
import { orbit } from './orbit';
import { spline } from './spline';
import { cut } from './cut';
import '../../../src/hud/styles.css';

const options = { orbit, spline, anchor, slide, arc, cut };
export type Variant = keyof typeof options | 'actual' | 'still';
export async function player(id: 'r32' | 'idr', mode: Variant) {
  const p = mountainPreset(id);
  const layout = circuitLayout(straight(), 80);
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
  r.circuitTime = id === 'idr' ? 'late_night' : 'midday';
  r.reserveInstruments(true);
  r['built'].vehicle.plateMesh.material.map = null;
  const view = r['cameraRig'],
    camera = view.camera;
  const empty = new Float32Array(0);
  const position = new THREE.Vector3().copy(v.position);
  const q = new THREE.Quaternion().copy(v.rotation);
  for (let k = 0; k < 120; k++) view.update(v, position, q, 1 / 60);
  r.renderFrame(v, 1, 1 / 60, 1000 / 60, 1, empty, empty, 0);
  render(
    h(DriveMeter, { source: v, language: 'ko', kind: 'ct-speed' }),
    document.querySelector('#hud-root')!,
  );
  const road = document.querySelector('.drive-meter')!.getBoundingClientRect().top;
  const base = camera.clone();
  const delta = camera.position.clone().sub(position);
  const theta = Math.atan2(delta.x, delta.z),
    distance = Math.hypot(delta.x, delta.z);
  const pitch = Math.asin(-camera.getWorldDirection(new THREE.Vector3()).y);
  if (mode === 'actual') r.beginLaunch(v);
  function at(k: number) {
    if (mode === 'actual' || mode === 'still')
      r.renderFrame(v, 1, 1 / 60, 1000 / 60, 1, empty, empty, 0);
    else if (k < 51) {
      camera.copy(base);
      options[mode]({
        camera,
        position,
        theta,
        distance,
        height: delta.y,
        pitch,
        length: p.halfLengthM,
        seconds: k / 60,
      });
    } else camera.copy(base);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const pt = position.clone().project(camera);
    return [
      camera.position.x,
      camera.position.y,
      camera.position.z,
      camera.fov,
      (1 + pt.x) * 720,
      ((1 - pt.y) * road) / 2,
      ...camera.quaternion.toArray(),
    ];
  }
  const motion = Array.from({ length: 55 }, (_, i) => at(i));
  return {
    shot(k: number) {
      const m = motion[k]!;
      camera.position.fromArray(m);
      camera.fov = m[3]!;
      camera.quaternion.fromArray(m, 6);
      camera.updateProjectionMatrix();
      const { data, mask } = pixels(r, road);
      return { data, mask };
    },
    finish() {
      r.dispose();
      sim.dispose();
      return { motion, backend: r['renderer'].backendName };
    },
  };
}
