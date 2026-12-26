import { climb } from './climb';
import { profile } from './profile';
import { raise } from './raise';
import * as T from 'three';
import { h, render } from 'preact';
import { HeadlessSimulation } from '../../../src/core/simulation';
import { CircuitField } from '../../../src/core/competition/field';
import { parseTrack, reverseRoute, circuitLayout } from '../../../src/shared/circuit/track';
import { mountainPreset } from '../../../src/shared/mountain-cars';
import { VEHICLE_PRESETS } from '../../../src/shared/presets';
import { createNpcRenderBuffer } from '../../../src/shared/phase2-types';
import { PHILLY_WORLD_LAYOUT as city, PHILLY_GRAPH as graph } from '../../../src/data/philly-city';
import { RendererController, type CityRenderInput } from '../../../src/renderer';
import { ChaseCameraRig } from '../../../src/renderer/camera-rig';
import { ChaseClearance } from '../../../src/renderer/chase-clearance';
import { DriveMeter } from '../../../src/hud/DriveMeter';
import { makeInput } from '../../headless/scenarios';
import { markers } from './markers';
import '../../../src/hud/styles.css';

export type Scene = 'city' | 'summit' | 'gp' | 'night';
const at = { city: 0, summit: 2595, gp: 94, night: 3075 };
export async function route(kind: Scene, stage: string) {
  const urban = kind === 'city',
    gp = kind === 'gp',
    night = kind === 'night';
  const path = gp ? 'gp' : 'haruna';
  const raw = urban
    ? undefined
    : parseTrack(await (await fetch('/circuits/' + path + '.json')).json(), path);
  const track = raw && (gp ? raw : reverseRoute(raw));
  const start = at[kind];
  const layout = track ? circuitLayout(track, start) : city;
  const p = urban ? VEHICLE_PRESETS.ff_compact : mountainPreset('r32');
  const sim = await HeadlessSimulation.create({
    layout,
    presetId: p.id,
    drivingMode: 'Sport',
    seed: 71,
  });
  sim.loadPreset(p, true);
  const speed = gp ? 39 : night ? 21 : 22;
  const field = track
    ? new CircuitField(
        sim,
        track,
        [
          { start, speed, preset: p, mode: 'Sport' },
          ...(night
            ? [
                {
                  start: start + 4,
                  speed: speed - 1.7,
                  preset: mountainPreset('nsx'),
                  mode: 'Sport' as const,
                },
              ]
            : []),
        ],
        71,
      )
    : undefined;
  const road: CityRenderInput | undefined = urban
    ? {
        npcs: createNpcRenderBuffer(1),
        guidePoints: [],
        curbZone: { active: false, purpose: null, x: 0, z: 0, yawRad: 0, widthM: 0, lengthM: 0 },
        troubles: [],
        nav3dEnabled: true,
        timeOfDay: 'midday',
      }
    : undefined;
  if (urban) sim.teleportToPose(2.4, -139.5, 0);
  const v = sim.getSnapshot();
  const r = await RendererController.create(
    document.querySelector('#canvas-root')!,
    layout,
    p,
    urban ? graph : undefined,
  );
  r.setGraphics('quality');
  r.circuitTime = night ? 'late_night' : 'midday';
  if (night) await r.showField(field!.cars);
  r['built'].vehicle.plateMesh.material.map = null;
  r.reserveInstruments(true);
  r.resetVisuals(v);
  const rig = r['cameraRig'],
    camera = rig.camera;
  const far = new ChaseCameraRig(camera.aspect, !urban, new ChaseClearance(layout));
  far.setVehicle(p);
  far.setFarChase(true);
  if (stage === 'assessment') {
    // Reproduce 65A by holding the new grade memory at its initial zero.
    const lens = rig['framing']!;
    const apply = lens.update.bind(lens);
    lens.update = (t, aspect, grade, reduced) => apply(t, aspect, grade, reduced, 0);
  }
  if (stage === 'height' && track) {
    const index = () => field!.cars[0]!.loc.index;
    far.setFarChase(false);
    raise(far, track, index, climb());
    raise(rig, track, index, profile());
    r.resetVisuals(v);
  }
  far.resetToSnapshot(v);
  const probes = markers(kind, r, track);
  const frames: number[][] = [],
    shifts: number[] = [];
  sim.eventBus.subscribe((e) => {
    if (e.type === 'shift') shifts.push(e.tick);
  });
  const empty = new Float32Array(0);
  const next = makeInput(0),
    hud = document.querySelector('#hud-root')!;
  const pos = new T.Vector3(),
    q = new T.Quaternion();
  let stopping = false,
    brake = -1;
  function step() {
    let own = next;
    if (!field) {
      if (v.position.z + 198.66 <= v.speedMs ** 2 / 13 + 7.4) stopping = true;
      next.throttle = stopping ? 0 : 0.74;
      next.brake = stopping ? 1 : 0;
      sim.step(next);
    } else {
      const [me, other] = field.cars;
      own = me!.driver.roll(me!, speed);
      field['inputs'][0] = own;
      if (other) {
        const input = other.driver.roll(other, speed - 1.7);
        const gap = pos.copy(other.state.position).distanceTo(v.position);
        if (gap <= 10.04) stopping = true;
        if (stopping) {
          input.brake = 0.65;
          input.throttle = 0;
          own.brake = 0.82;
          own.throttle = 0;
        } else input.brake = 0;
        field['inputs'][1] = input;
      } else if (gp && me!.loc.index >= 144) {
        own.brake = 0.85;
        own.throttle = 0;
        stopping = true;
      }
      field['advance']();
    }
    if (stopping && brake < 0) brake = v.tick;
    if (v.totalCollisions || v.tick > 1800)
      throw Error('Unexpected route ' + kind + ' at ' + v.tick);
    const b = field?.cars[1]?.state;
    frames.push([
      v.tick,
      v.position.x,
      v.position.y,
      v.position.z,
      v.speedKmh,
      v.gear,
      v.engineRpm,
      own.steer,
      own.throttle,
      own.brake,
      field?.cars[0]?.loc.index ?? -1,
      b?.position.x ?? 0,
      b?.position.z ?? 0,
      Number(b?.brakingLightsOn ?? false),
    ]);
  }
  function update() {
    step();
    step();
    const j = field?.cars[0]?.loc.index ?? 0;
    r.renderFrame(v, 1, 1 / 60, 1000 / 60, 1, empty, empty, 0, road);
    const station = track?.points[j];
    const yaw = Math.atan2(
      2 * (v.rotation.y * v.rotation.w + v.rotation.z * v.rotation.x),
      1 - 2 * (v.rotation.y ** 2 + v.rotation.x ** 2),
    );
    const grade = station
      ? (station.grade * 0.7 + track!.points[j + 6]!.grade * 0.3) *
        Math.cos(yaw - Math.atan2(-station.rz, station.rx))
      : 0;
    far.update(v, pos.copy(v.position), q.copy(v.rotation), 1 / 60, grade);
    probes.refresh(v.simTimeSec);
    const lead = field?.cars[1]?.state;
    const gap = lead ? pos.copy(lead.position).distanceTo(v.position) : 0;
    const done = urban
      ? stopping && v.speedKmh < 0.5
      : gp
        ? j >= 164
        : night
          ? brake > 0 && v.tick > brake + 65
          : j >= 2675;
    return {
      tick: v.tick,
      speed: v.speedKmh,
      j,
      grade,
      eyes: [far.camera.position.y - v.position.y, camera.position.y - v.position.y],
      brake,
      lit: !!lead?.brakingLightsOn,
      gap,
      far: probes.read(far.camera),
      near: probes.read(camera),
      done,
    };
  }
  function shot(near: boolean) {
    render(h(DriveMeter, { source: v, language: 'ko', kind: 'ct-speed' }), hud);
    const cam = near ? camera : far.camera;
    r['renderer'].render(r['built'].scene, cam);
    return { eye: cam.position.toArray(), q: cam.quaternion.toArray(), fov: cam.fov };
  }
  return {
    async switchView(mode: 'hood' | 'cockpit' | 'rear' | 'chase') {
      r.view.rear = mode === 'rear';
      if (!r.view.rear) await r.view.select(mode === 'rear' ? 'chase' : mode, 64);
      r.renderFrame(v, 1, 1 / 60, 1000 / 60, 1, empty, empty, 0, road);
      const visible = probes.read(camera);
      const pose = shot(true);
      return {
        mode,
        visible,
        ...pose,
        body: r['built'].vehicle.root.visible,
        cabin: !!r.view.cabin?.group.visible,
      };
    },
    test: probes.raw,
    black: probes.black,
    update,
    shot,
    finish() {
      probes.dispose();
      r.dispose();
      sim.dispose();
      return { frames, shifts, backend: r['renderer'].backendName };
    },
  };
}
