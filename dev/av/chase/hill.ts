import { Quaternion, Vector3 } from 'three';
import { HeadlessSimulation } from '../../../src/core/simulation';
import { CircuitField } from '../../../src/core/competition/field';
import { RendererController } from '../../../src/renderer';
import { mountainPreset } from '../../../src/shared/mountain-cars';
import { circuitLayout } from '../../../src/shared/circuit/track';
import { straight } from '../../legends/straight';
import { pixels } from './pixels';
import type { Model } from './travel';
import type { Option } from './view';
import '../../../src/hud/styles.css';

export async function hill(id: Model, mode: Option) {
  const track = straight(true),
    start = 422;
  const layout = circuitLayout(track, start);
  const p = mountainPreset(id);
  const sim = await HeadlessSimulation.create({
    layout,
    seed: 73,
    presetId: p.id,
    drivingMode: 'Sport',
  });
  sim.loadPreset(p, true);
  const field = new CircuitField(
    sim,
    track,
    [
      { preset: p, mode: 'Sport', start, speed: 30 },
      { preset: mountainPreset('nsx'), mode: 'Sport', start: start + 4, speed: 30, lateral: 0.65 },
    ],
    73,
  );
  const v = field.cars[0]!.state,
    lead = field.cars[1]!.state;
  const r = await RendererController.create(document.querySelector('#canvas-root')!, layout, p);
  r.circuitTime = 'late_night';
  await r.showField(field.cars);
  r.setFarChase(mode === 'far');
  r.reserveInstruments(false);
  r['built'].vehicle.plateMesh.material.map = null;
  const view = r['cameraRig'],
    camera = view.camera;
  const empty = new Float32Array(0),
    pos = new Vector3(),
    q = new Quaternion();
  const trace: number[][] = [],
    shifts: number[] = [];
  sim.eventBus.subscribe((e) => {
    if (e.type === 'shift') shifts.push(e.tick);
  });
  function advance(tick: number) {
    while (v.tick < tick) {
      for (let i = 0; i < 2; i++) {
        field.roll(30);
        trace.push([
          v.tick,
          v.position.x,
          v.position.y,
          v.position.z,
          v.speedKmh,
          v.gear,
          v.engineRpm,
          Number(v.brakingLightsOn),
          lead.position.x,
          lead.position.y,
          lead.position.z,
        ]);
      }
      if (v.totalCollisions || v.tick > 990) throw Error('Hill ' + v.tick);
      if (v.tick === tick) break;
      const j = field.cars[0]!.loc.index;
      r['road']!.update(v.position);
      view.update(
        v,
        pos.copy(v.position),
        q.copy(v.rotation),
        1 / 60,
        track.points[j]!.grade * 0.7 + track.points[j + 6]!.grade * 0.3,
      );
    }
    r.renderFrame(v, 1, 1 / 60, 1000 / 60, 1, empty, empty, 0);
    const { data, mask } = pixels(r, innerHeight);
    const eye = camera.position
      .clone()
      .sub(v.position)
      .applyQuaternion(q.copy(v.rotation).invert());
    const pt = pos.copy(lead.position).project(camera);
    const leadRow = ((1 - pt.y) * innerHeight) / 2;
    if (Math.abs(pt.x) > 1 || leadRow < 0 || leadRow >= data.top || camera.fov !== 64)
      throw Error(JSON.stringify({ pt, leadRow, data, fov: camera.fov }));
    return {
      data: {
        ...data,
        eye: eye.toArray(),
        degrees: camera.fov,
        kmh: 108,
        speed: v.speedKmh,
        tick: v.tick,
        gear: v.gear,
        braking: v.brakingLightsOn,
        leadRow,
        grade: track.points[field.cars[0]!.loc.index]!.grade,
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
