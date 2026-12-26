import { tangent } from './tangent';
import { clearance } from './floor';
import { until } from '../load/check';
import * as T from 'three';
import { render, h } from 'preact';
import type { CarId } from '../../../src/shared/fleet';
import { mountainPreset } from '../../../src/shared/mountain-cars';
import { circuitLayout, parseTrack, reverseRoute } from '../../../src/shared/circuit/track';
import { HeadlessSimulation } from '../../../src/core/simulation';
import { RendererController } from '../../../src/renderer';
import { parts } from '../../../src/renderer/vehicle-parts';
import { decodeModel } from '../../../src/renderer/vehicle-decoder';
import { DriveMeter } from '../../../src/hud/DriveMeter';
import { makeInput } from '../../headless/scenarios';
import { straight } from '../../legends/straight';
import { pixels } from '../chase/pixels';
import '../../../src/hud/styles.css';

export async function road(
  id: CarId,
  file: string,
  live = false,
  at = 0,
  night = false,
  broken = false,
) {
  const p = mountainPreset(id);
  const track = at
    ? reverseRoute(parseTrack(await (await fetch('/circuits/haruna.json')).json(), 'haruna'))
    : straight();
  const j = at || 80;
  const layout = circuitLayout(track, j);
  const sim = await HeadlessSimulation.create({
    layout,
    seed: 71,
    presetId: p.id,
    drivingMode: 'Sport',
  });
  sim.loadPreset(p, true);
  sim.createCircuitField([{ preset: p, mode: 'Sport' }]).stage(0, j, 0, 0);
  const v = sim.getSnapshot();
  const r = await RendererController.create(document.querySelector('#canvas-root')!, layout, p);
  r.setGraphics('quality');
  r.circuitTime = night ? 'late_night' : 'midday';
  r.reserveInstruments(true);
  const rig = r['cameraRig'],
    vehicle = r['built'].vehicle,
    slot = r['media'];
  const saved = vehicle.plateMesh.material.map;
  vehicle.plateMesh.material.map = null;
  vehicle.plateMesh.material.color.setHex(0xb1b1b1);
  if (!live) {
    slot.clear();
    if (file) {
      const art = parts(
        await decodeModel(await (await fetch(file)).arrayBuffer()),
        vehicle,
        id,
        false,
      );
      await slot.replace(async () => art);
    }
  } else {
    await until(() => !slot['pending'], 'model');
    if (broken ? !slot['failed'] || slot.current : slot.current?.id !== id)
      throw Error('Model did not load as expected');
  }
  if (!broken) r.resetVisuals(v);
  const hud = document.querySelector('#hud-root')!;
  const trace: number[][] = [],
    shifts: number[] = [];
  sim.eventBus.subscribe((e) => {
    if (e.type === 'shift') shifts.push(e.tick);
  });
  const empty = new Float32Array(0);
  const gas = makeInput(1),
    brake = makeInput(0, 1),
    pos = new T.Vector3(),
    q = new T.Quaternion();
  function frame() {
    r.renderFrame(v, 1, 1 / 60, 1000 / 60, 1, empty, empty, 0);
  }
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
  function drive(ticks: number, stop = false, steer = 0) {
    const pedal = stop ? brake : gas;
    pedal.steer = steer;
    for (let i = 0; i < ticks; i += 2) {
      step(pedal);
      step(pedal);
      if (v.totalCollisions) throw Error('Unexpected contact ' + v.tick);
      if (i + 2 < ticks) {
        r['road']!.update(v.position);
        rig.update(v, pos.copy(v.position), q.copy(v.rotation), 1 / 60);
      }
    }
    frame();
  }
  const cv = document.createElement('canvas');
  cv.width = innerWidth;
  cv.height = innerHeight;
  const ctx = cv.getContext('2d')!;
  function photo() {
    const target = r['renderer'];
    target.render(r['built'].scene, rig.camera);
    ctx.drawImage(target.domElement, 0, 0);
    const picture = cv.toDataURL('image/png').split(',')[1]!;
    const { data, mask } = pixels(r, 787);
    return { picture, mask, data };
  }
  function detail() {
    const body = vehicle.bodyTiltGroup.getObjectByName('Body');
    const wheels = vehicle.wheelPivots.map((o, i) => {
      const steer = o.getObjectByName('Steer_' + ['FL', 'FR', 'RL', 'RR'][i]);
      const spin = steer?.children.find((n) => n.name.startsWith('Spin_'));
      return [
        o.position.x,
        o.position.y,
        o.position.z,
        o.rotation.y,
        vehicle.wheelSpinners[i]!.rotation.x,
        spin?.rotation.x,
        steer?.getWorldPosition(new T.Vector3()).distanceTo(o.position),
      ];
    });
    return {
      tick: v.tick,
      speed: v.speedKmh,
      gear: v.gear,
      brake: v.brakingLightsOn,
      grounded: v.groundedWheels,
      eye: rig.camera.position.toArray(),
      lens: rig.camera.fov,
      wheels,
      body: !!body,
      lift: ['L', 'R'].map((side) => body?.getObjectByName('Lift_' + side)?.rotation.x),
      inside: !!r.view.cabin?.group.visible,
      modelSeat: !!r.view.cabin?.group.getObjectByName('Cabin'),
      wheelTurn: r.view.cabin?.group.getObjectByName('Handwheel')?.rotation.z,
      expectTurn: r.view.cabin && v.steeringAngleRad * r.view.cabin.layout.ratio,
      dialSpeed: r.view.cabin?.dials.speed,
      seat: r.view.cabin?.layout.x,
    };
  }
  async function shot(label: string) {
    if (label === 'grid' || label === 'launch') {
      for (let i = 0; i < 120; i++) rig.update(v, pos.copy(v.position), q.copy(v.rotation), 1 / 60);
      if (label === 'launch') r.beginLaunch(v);
      frame();
      r.launch.skip();
    }
    if (label === 'road') drive(342);
    if (label === 'driver' || label === 'wide') {
      await r.view.select('cockpit', label === 'wide' ? 78 : 64);
      frame();
    }
    if (label === 'stop') {
      await r.view.select('chase', 64);
      r.circuitTime = 'late_night';
      // Settle the lighting while stopped at one physical point.
      for (let i = 0; i < 96; i++) r.renderFrame(v, 1, 0.05, 50, 1, empty, empty, 0);
      drive(22, true);
    }
    if (label === 'hood' || label === 'cockpit' || label === 'steer') {
      await r.view.select(label === 'hood' ? 'hood' : 'cockpit');
      if (label === 'steer') drive(12, false, -1);
      else frame();
    }
    render(h(DriveMeter, { source: v, language: 'ko', kind: 'ct-speed' }), hud);
    return detail();
  }
  const grid = vehicle.circuitShadow!.grid;
  const sample = grid.distance;
  return {
    chase(ticks: number, braking: number) {
      vehicle.bodyMat.color.setHex(0x858585);
      for (let i = 0; i < 96; i++) r.renderFrame(v, 1, 0.05, 50, 1, empty, empty, 0);
      drive(ticks);
      if (braking) drive(braking, true);
      return { ...photo(), status: detail() };
    },
    async stage(plan: boolean) {
      grid.distance = plan ? tangent(vehicle.blobShadow) : sample;
      const status = await shot('launch');
      return {
        ...status,
        miss: clearance(track, j, vehicle, p),
        patches: vehicle.tyreShadows.geometry.drawRange.count / 6,
      };
    },
    async retry() {
      r.resetVisuals(v);
      await until(() => !slot['pending'], 'retry');
      if (slot.current?.id !== id) throw Error('Failed to recover');
      frame();
      return detail();
    },
    async switchCar(other: CarId) {
      const spec = mountainPreset(other);
      sim.loadPreset(spec, true);
      r.applyPresetVisuals(spec);
      r.resetVisuals(v);
      await until(() => !slot['pending'], 'switch');
      await r.view.select('cockpit');
      frame();
      return { id: slot.current?.id, ...detail() };
    },
    drive,
    shot,
    photo,
    detail,
    finish() {
      vehicle.plateMesh.material.map = saved;
      const backend = r['renderer'].backendName;
      r.dispose();
      sim.dispose();
      return { trace, shifts, backend };
    },
  };
}
