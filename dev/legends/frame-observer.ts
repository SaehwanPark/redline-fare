import type { Mesh } from 'three';
import type { CircuitReplay } from '../../src/circuit-replay';
import type { frameTape } from './frame-tape';
import type {} from '../art/zip-driver';

// Inspect the production scene. Return its actual triangles, wheel pivots
// and shadow patches so geometry checks can run off the browser thread.
export function frameObserver(tape: Awaited<ReturnType<typeof frameTape>>) {
  const session = window.zipSession!;
  const { sim, renderer } = session;
  const input = tape.blank;
  const v = sim.getSnapshot(),
    rig = renderer['built'].vehicle;
  const controls = new Float64Array(
    Uint8Array.from(atob(tape.data), (c) => c.charCodeAt(0)).buffer,
  );
  const poses = new Float64Array((controls.length / 3) * 7);
  const clock = renderer['playback'] as CircuitReplay;
  if (v.tick || clock.available) throw new Error('Not an empty start');
  let s = 0;
  const tick = clock.tick;
  clock.tick = function (v, c) {
    tick.call(this, v, c);
    if (c.fault || c.lap > 1) throw new Error('Invalid approach ' + c.loc.s);
    s = c.loc.s;
  };
  const seen = new Set<string>();
  const blank = new Float32Array(0);
  return {
    advance(i: number) {
      const target = tape.stops[i]!;
      while (v.tick < target.tick) {
        const j = v.tick * 3;
        input.throttle = controls[j]!;
        input.brake = controls[j + 1]!;
        input.steer = controls[j + 2]!;
        session.step(input);
        if (v.tick !== j / 3 + 1 || v.totalCollisions || sim.getPoseRevision())
          throw Error('Unexpected step');
        const p = v.position,
          q = v.rotation;
        poses.set([p.x, p.y, p.z, q.x, q.y, q.z, q.w], (v.tick - 1) * 7);
      }
      if (s !== target.s || v.speedKmh !== target.speed)
        throw new Error('Pose mismatch ' + [v.tick, s, target.s]);
    },
    async finish() {
      return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', poses.buffer)));
    },
    async capture(hood: boolean) {
      if (renderer.hoodView !== hood) throw Error('Camera did not switch');
      renderer.resetVisuals(v);
      session.draw(false);
      for (let i = 0; i < 12; i++)
        renderer.renderFrame(v, 1, 1 / 60, 1000 / 60, 0, blank, blank, 0);
      await renderer.afterSubmission();
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const { backendName, drawCalls, triangles, drsScale } = renderer.renderFrame(
        v,
        1,
        1 / 60,
        1000 / 60,
        0,
        blank,
        blank,
        0,
      );
      const camera = renderer['cameraRig'].camera;
      const shape = rig.bodyTiltGroup.children
        .filter((m) => m.visible)
        .map((m) => {
          const g = (m as Mesh).geometry;
          if (!g?.isBufferGeometry) throw Error('Expected a body mesh');
          const id = g.uuid;
          const vertices = seen.has(id)
            ? undefined
            : {
                position: Array.from(g.getAttribute('position').array),
                index: g.index ? Array.from(g.index.array) : null,
              };
          seen.add(id);
          return { id, vertices, matrix: m.matrixWorld.toArray() };
        });
      const shadow = rig.tyreShadows.geometry;
      const panels = Array.from(document.querySelectorAll('.ct-hud,.ct-live button'), (n) => {
        const { left, top, right, bottom } = n.getBoundingClientRect();
        return { left, top, right, bottom };
      });
      return {
        model: sim.getPreset().track!.model,
        backendName,
        drawCalls,
        triangles,
        drsScale,
        hood,
        s,
        tick: v.tick,
        speed: v.speedKmh,
        fov: camera.fov,
        eye: camera.position.toArray(),
        wing: rig.wing ? [-rig.wing.rotation.x, v.track!.electric!.wingRad] : undefined,
        vents: rig.vents.map((m) => [-m.rotation.x, v.track!.hybrid!.ventRad]),
        camera: {
          near: camera.near,
          far: camera.far,
          aspect: camera.aspect,
          quaternion: camera.quaternion.toArray(),
        },
        vehicle: {
          presetId: v.presetId,
          position: v.position,
          rotation: v.rotation,
          tick: v.tick,
          speedKmh: v.speedKmh,
        },
        panels,
        shape,
        body: rig.bodyTiltGroup.matrixWorld.toArray(),
        count: shadow.drawRange.count,
        patches: Array.from(shadow.getAttribute('position').array),
        wheels: rig.wheelPivots.map((pivot, i) => ({
          center: pivot.position.toArray(),
          rotation: pivot.getWorldQuaternion(pivot.quaternion.clone()).toArray(),
          z: rig.wheelOffsets[i]!.z,
          normal: v.wheels[i]!.contactNormal,
          grounded: v.wheels[i]!.grounded,
        })),
      };
    },
  };
}
export type Frame = Awaited<ReturnType<ReturnType<typeof frameObserver>['capture']>>;
