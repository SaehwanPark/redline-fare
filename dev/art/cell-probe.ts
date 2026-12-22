import { maskPass } from './field-mask';
import * as THREE from 'three';
import type { SessionHooks } from '../../src/center-session';
import type { Track } from '../../src/shared/circuit/track';
import { makeInput } from '../headless/scenarios';

function crossing(track: Track, target: number, forest: boolean, verge: boolean) {
  const span = verge ? 64 : forest ? 80 : 160;
  const offset = forest ? 0.5 : 0;
  const cell = (v: number) => Math.floor(v / span + offset);
  let best = null;
  for (const [i, a] of track.points.entries()) {
    const b = track.points[i + 1];
    if (!b) continue;
    for (const axis of ['x', 'z'] as const) {
      const d = b[axis] - a[axis];
      if (Math.abs(d) < 1.68 || cell(a[axis]) === cell(b[axis])) continue;
      const line = (Math.max(cell(a[axis]), cell(b[axis])) - offset) * span;
      const t = (line - a[axis]) / d;
      const s = a.s + t * (b.s - a.s);
      const delta = Math.abs(s - target);
      if (best && best.delta < delta) continue;
      best = { i, axis, line, s, delta, t, span, offset };
    }
  }
  if (!best || best.delta > 225) throw Error('No transverse cell boundary near ' + target);
  return best;
}

// Drive across a streaming boundary one physics tick at a time. A control
// keeps the camera, game clock and current simulation fixed and refreshes
// only the geometry using the immediately preceding cell coordinates.
export function attachCells({ sim, renderer, draw }: SessionHooks) {
  const road = renderer['road']!;
  const { scene, batches, forest } = renderer['built'];
  const camera = renderer['cameraRig'].camera;
  const current = sim.getSnapshot();
  const raw = makeInput();
  const blank = new Float32Array(0);
  const earlier = new THREE.Vector3();
  let marker: ReturnType<typeof crossing>,
    trees = false,
    grass = false;
  let changed = false;
  const paint = () => renderer['renderer'].render(scene, camera);
  let mask: ReturnType<typeof maskPass> | undefined;
  const audit = {
    mask(target: 'sign' | 'exit' | 'ghost', bare: boolean) {
      mask ??= maskPass(renderer);
      return mask(target, bare);
    },
    line(target: number, treesOnly: boolean, direction: number, speed: number, grassOnly = false) {
      marker = crossing(road.track, target, treesOnly, grassOnly);
      grass = grassOnly;
      trees = treesOnly;
      changed = false;
      const { i, t } = marker;
      const a = road.track.points[i]!,
        b = road.track.points[i + 1]!;
      const tangent = new THREE.Vector3().subVectors(b, a).normalize().multiplyScalar(direction);
      sim.reset(71, 'ff_compact', 'Sport');
      sim.recoverCircuit(i);
      const rig = sim['rig'],
        body = rig['chassisBody'];
      const p = new THREE.Vector3()
        .lerpVectors(a, b, t)
        .addScaledVector(tangent, (-3.5 * speed) / 120);
      p.y += body.translation().y - a.y;
      body.setTranslation(p, true);
      if (direction < 0) {
        const q = new THREE.Quaternion()
          .copy(body.rotation())
          .multiply(new THREE.Quaternion(0, 1, 0, 0));
        body.setRotation(q, true);
      }
      body.setLinvel(tangent.multiplyScalar(speed), true);
      rig['world'].propagateModifiedBodyPositionsToColliders();
      rig['terrain']!.center.index = i;
      rig['terrain']!.update(p.x, p.z);
      rig['syncSnapshot'](1 / 120);
      road.update(p, i);
      renderer.resetVisuals(current);
      // Start the procedural road vibration at the same point in every
      // passage. Subsets must reproduce the full run on either build.
      renderer['cameraRig']['shakePhase'] = 0;
      return { marker, car: sim.getPreset().id, position: p.toArray() };
    },
    next() {
      earlier.copy(current.position);
      sim.step(raw);
      const { axis, span, offset } = marker;
      const cell = (p: { x: number; z: number }) => Math.floor(p[axis] / span + offset);
      const from = cell(earlier),
        to = cell(current.position);
      changed = from !== to;
      draw(false);
      const stats = renderer.renderFrame(current, 1, 1 / 120, 1000 / 120, 0, blank, blank, 0);
      return {
        backend: stats.backendName,
        calls: stats.drawCalls,
        triangles: stats.triangles,
        state: {
          tick: current.tick,
          position: { ...current.position },
          rotation: { ...current.rotation },
          from,
          to,
          speed: current.speedKmh,
          collisions: current.totalCollisions,
          camera: [camera.fov, ...camera.matrixWorld.elements],
          wheels: current.wheels.map((w) => [
            w.grounded,
            w.normalLoadN,
            w.slipAngleRad,
            w.slipRatio,
          ]),
        },
      };
    },
    alternate(previous: boolean) {
      if (!changed) throw Error('No boundary crossing');
      const p = previous ? earlier : current.position;
      const layer = grass ? batches?.grass : trees ? forest : batches;
      if (!layer) throw Error('No circuit layers');
      const visible = scene.children.filter(
        (o): o is THREE.InstancedMesh => o instanceof THREE.InstancedMesh && o.count > 0,
      );
      const was = visible.map((o) => o.visible);
      layer.update(p.x, p.z);
      const switched = visible.filter((o, i) => o.visible !== was[i]);
      if (grass && switched.some((o) => o.name !== 'grass')) throw Error('Unexpected group change');
      paint();
      return { groups: switched.length, instances: switched.reduce((sum, o) => sum + o.count, 0) };
    },
  };
  window.cellAudit = audit;
  return audit;
}
declare global {
  interface Window {
    cellAudit: ReturnType<typeof attachCells>;
  }
}
