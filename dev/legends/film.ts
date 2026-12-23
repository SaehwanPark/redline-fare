import {
  wheelOpening,
  trackBodyY,
  rolledLip,
  archSegments,
} from '../../src/renderer/vehicle-arches';
import { Vector3, Quaternion } from 'three';
import { visibility } from '../art/sight';
import type { CircuitReplay } from '../../src/circuit-replay';
import type { SessionHooks } from '../../src/center-session';
import type { LapClock } from '../../src/shared/circuit/timing';
import { boardPositions } from '../../src/renderer/circuit-boards';
import { offset } from '../../src/renderer/circuit-location';
import { edge } from '../../src/shared/circuit/ribbon';
import { LimitDriver } from './driver';
import { recording } from './recording';

export function attach(hooks: SessionHooks, get: () => LapClock, replay: CircuitReplay | null) {
  const { renderer, sim } = hooks;
  const v = sim.getSnapshot(),
    spec = sim.getPreset(),
    c = get(),
    blank = new Float32Array(0);
  const rig = renderer['built'].vehicle,
    cam = renderer['cameraRig'].camera;
  const meshes = rig.bodyTiltGroup.children.filter((m) => m.visible);
  const driver = new LimitDriver(c.track, spec, 731, 0.8);
  const chase = spec.track?.model === 'evo' ? new LimitDriver(c.track, spec, 731, 0.799) : null;
  const boards = boardPositions(c.track).brakes;
  const vents = () => {
    if (spec.track?.model !== 'one' && spec.track?.model !== 'evo') return;
    const angle = v.track!.hybrid!.ventRad;
    const blades = rig.vents.map((m) => -m.rotation.x);
    if (blades.length !== (spec.track.model === 'one' ? 5 : 1) || blades.some((a) => a !== angle))
      throw Error('vent desync');
    return { angle, blades };
  };
  const wingChecks: {
    vents?: ReturnType<typeof vents>;
    tick: number;
    state: string;
    opening: number;
    angle: number;
    rendered: number;
    service: number;
    drag: number;
    front: number;
    rear: number;
  }[] = [];
  function step() {
    hooks.step((c.lap === 2 && chase ? chase : driver).drive(v, c.loc));
    const aero = v.track,
      e = aero?.electric;
    if (aero && e && wingChecks.length < 4) {
      const state = wingChecks.length;
      if (
        state === 0 ||
        (state === 1 && e.opening >= 0.5) ||
        (state === 2 && e.opening === 1) ||
        (state === 3 && e.serviceN > 500)
      ) {
        render();
        const rendered = -rig.wing!.rotation.x;
        if (e.wingRad !== rendered || (e.serviceN > 0 && e.opening !== 0))
          throw Error('wing desync');
        wingChecks.push({
          tick: v.tick,
          state: ['start', 'moving', 'open', 'braking'][state]!,
          opening: e.opening,
          angle: e.wingRad,
          vents: vents(),
          rendered,
          service: e.serviceN,
          drag: aero.dragN,
          front: aero.frontDownN,
          rear: aero.rearDownN,
        });
      }
    }
    if (c.fault || v.totalCollisions || !v.tick) throw Error('fault at ' + c.loc.s);
  }
  function render() {
    return renderer.renderFrame(v, 1, 1 / 60, 1000 / 60, 0, blank, blank, 0);
  }
  const inspect = () => {
    const well = wheelOpening(spec);
    const shadow = rig.tyreShadows.geometry.getAttribute('position');
    const center = new Vector3(),
      corner = new Vector3(),
      point = new Vector3();
    let patch = 0,
      maxGap = 0,
      minClearance = 10;
    // Overbound the real 81 mm tread and beveled shoulders by a 112 mm half-width cylinder.
    const body = rig.bodyTiltGroup.matrixWorld.clone().invert();
    const q = new Quaternion();
    for (let i = 0; i < 4; i++) {
      const w = v.wheels[i]!,
        pivot = rig.wheelPivots[i]!;
      const z = rig.wheelOffsets[i]!.z;
      const radius = spec.wheelRadiusM;
      pivot.getWorldQuaternion(q);
      for (let j = 0; j < 64; j++) {
        const a = (j * Math.PI) / 32;
        for (const side of [-1, 1]) {
          point
            .set(0.112 * side, Math.cos(a) * radius, Math.sin(a) * radius)
            .applyQuaternion(q)
            .add(pivot.position)
            .applyMatrix4(body);
          const distance = Math.hypot(Math.max(0, point.y - (well.y + trackBodyY)), point.z - z);
          minClearance = Math.min(
            minClearance,
            (well.radius - rolledLip) * Math.cos(Math.PI / (2 * archSegments)) - distance,
          );
        }
      }
      if (!w.grounded) continue;
      center.set(0, 0, 0);
      for (let j = 0; j < 4; j++)
        center.addScaledVector(corner.fromBufferAttribute(shadow, 4 * patch + j), 0.25);
      point
        .copy(pivot.position)
        .addScaledVector(corner.copy(w.contactNormal).normalize(), -radius + 0.009);
      maxGap = Math.max(maxGap, center.distanceTo(point));
      patch++;
    }
    if (patch * 6 !== rig.tyreShadows.geometry.drawRange.count) throw Error('missing shadow');
    return { maxGap, minClearance, patch };
  };
  function sight() {
    const m = renderer['ghostCar']?.mesh;
    const playback = !!(chase && replay?.lap && m?.visible);
    const mask = playback ? [...meshes, m!] : meshes;
    const targets = boards
      .filter(({ p }) => p.s - c.loc.s >= 16 && p.s - c.loc.s < 130)
      .map(({ p, side, h }) => {
        const [x, y, z] = offset(p, edge(p, side * 4) + side * 1.14, h + 0.515);
        return { name: 'board-' + p.s, x, y, z };
      });
    const view = visibility(cam, v, targets, mask);
    const projected = playback
      ? visibility(
          cam,
          v,
          [{ name: 'ghost', x: m!.position.x, y: m!.position.y + 0.12, z: m!.position.z }],
          meshes,
        ).targets[0]
      : undefined;
    const panels = Array.from(document.querySelectorAll('.ct-hud, .ct-live button'), (n) =>
      n.getBoundingClientRect(),
    );
    const inside = view.targets.filter((t) => !t.outside);
    return {
      ghost:
        projected && replay?.lap && m
          ? {
              ...projected,
              hud: panels.some(
                (r) =>
                  r.left < projected.x &&
                  r.right > projected.x &&
                  r.top < projected.y &&
                  r.bottom > projected.y,
              ),
              lap: replay.lap.time,
              elapsed: replay.elapsed,
              opacity: m.material.opacity,
            }
          : undefined,
      eye: view.eye,
      fov: view.fov,
      inside: inside.map((t) => ({
        name: t.name,
        x: t.x,
        y: t.y,
        blocked: t.blocked,
        hud: panels.some((r) => r.left < t.x && r.right > t.x && r.top < t.y && r.bottom > t.y),
      })),
    };
  }
  const probe = {
    recording: () => recording(spec),
    wing: () => wingChecks,
    position(s: number) {
      while (c.lap === 0 || c.loc.s < s) {
        if (v.tick > 120000) throw Error('missed mark');
        step();
      }
    },
    pursuit(s: number) {
      if (!chase || !replay) throw Error('missing pursuit');
      replay.enabled = true;
      while (c.lap < 2 || c.loc.s < s) {
        if (v.tick > 115000 || c.lap > 2) throw Error('missing second lap');
        step();
      }
      if (!replay.lap || replay.lap.time !== c.best?.time) throw Error('missing personal best');
    },
    async shot(hood: boolean, hide = false) {
      if (chase && replay) replay.enabled = !hide;
      renderer.hoodView = hood;
      renderer.resetVisuals(v);
      hooks.draw(false);
      for (let i = 0; i < 12; i++) render();
      // Three groups submissions by animation frame. Finish warmup before
      // sampling a single real frame, or the renderer reports their sum.
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      const { backendName, drawCalls, triangles } = render();
      return {
        model: spec.track?.model,
        backendName,
        drawCalls,
        triangles,
        hood,
        tick: v.tick,
        vents: vents(),
        wing: rig.wing ? [-rig.wing.rotation.x, v.track!.electric!.wingRad] : undefined,
        s: c.loc.s,
        speed: v.speedKmh,
        ...inspect(),
        ...sight(),
      };
    },
  };
  window.legendProbe = probe;
  return probe;
}
declare global {
  interface Window {
    legendProbe: ReturnType<typeof attach>;
  }
}
