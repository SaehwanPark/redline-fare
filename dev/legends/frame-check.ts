import assert from 'node:assert/strict';
import {
  Vector3,
  Quaternion,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  DoubleSide,
  BufferGeometry,
  Float32BufferAttribute,
  PerspectiveCamera,
} from 'three';
import {
  wheelOpening,
  archSegments,
  rolledLip,
  trackBodyY,
} from '../../src/renderer/vehicle-arches';
import { boardPositions } from '../../src/renderer/circuit-boards';
import { offset } from '../../src/renderer/circuit-location';
import { edge } from '../../src/shared/circuit/ribbon';
import { legendPreset } from '../../src/shared/circuit/legends';
import { visibility } from '../art/sight';
import type { Frame } from './frame-observer';
import { north } from './frame-tape';

const brakes = boardPositions(north).brakes;

// Use the same conservative tyre envelope and 5 by 3 line-of-sight grid
// as the independent model checks, this time on the extracted game's data.
function wheels(f: Frame) {
  assert(f.model);
  const spec = legendPreset(f.model);
  const radius = spec.wheelRadiusM,
    well = wheelOpening(spec);
  const bound = (well.radius - rolledLip) * Math.cos(Math.PI / (2 * archSegments));
  const body = new Matrix4().fromArray(f.body).invert();
  let minClearance = Infinity,
    maxGap = 0;
  assert.equal(f.count, 24);
  assert.equal(f.wheels.length, 4);
  for (const [i, w] of f.wheels.entries()) {
    assert(w.grounded);
    const center = new Vector3().fromArray(w.center);
    const rotation = new Quaternion().fromArray(w.rotation);
    const contact = center
      .clone()
      .addScaledVector(new Vector3().copy(w.normal).normalize(), 0.009 - radius);
    const patch = new Vector3();
    for (let k = 0; k < 4; k++)
      patch.addScaledVector(new Vector3().fromArray(f.patches, i * 12 + k * 3), 0.25);
    maxGap = Math.max(maxGap, patch.distanceTo(contact));
    for (let k = 0; k < 64; k++)
      for (const side of [-1, 1]) {
        const a = (k * Math.PI) / 32;
        const p = new Vector3(0.112 * side, Math.cos(a) * radius, Math.sin(a) * radius)
          .applyQuaternion(rotation)
          .add(center)
          .applyMatrix4(body);
        const depth = Math.hypot(Math.max(0, p.y - well.y - trackBodyY), p.z - w.z);
        minClearance = Math.min(minClearance, bound - depth);
      }
  }
  assert(minClearance >= 0 && maxGap < 0.001, JSON.stringify({ minClearance, maxGap }));
  return { minClearance, maxGap, patch: 4 };
}

export function survey() {
  const geometries = new Map<string, BufferGeometry>();
  const material = new MeshBasicMaterial({ side: DoubleSide });
  return (f: Frame) => {
    const { near, far, aspect, quaternion } = f.camera;
    const camera = new PerspectiveCamera(f.fov, aspect, near, far);
    camera.position.fromArray(f.eye);
    camera.quaternion.fromArray(quaternion);
    const actual = f.shape.map(({ id, vertices, matrix }) => {
      if (vertices) {
        const g = new BufferGeometry();
        g.setAttribute('position', new Float32BufferAttribute(vertices.position, 3));
        if (vertices.index) g.setIndex(vertices.index);
        geometries.set(id, g);
      }
      const geometry = geometries.get(id);
      assert(geometry);
      const mesh = new Mesh(geometry, material);
      mesh.matrixWorld.fromArray(matrix);
      return mesh;
    });
    assert(actual.length);
    const boards = brakes
      .filter(({ p }) => p.s - f.s >= 16 && p.s - f.s < 130)
      .map(({ p, side, h }) => {
        const [x, y, z] = offset(p, edge(p, side * 4) + side * 1.14, h + 0.515);
        return { name: 'board-' + p.s, x, y, z };
      });
    const inside = visibility(camera, f.vehicle, boards, actual)
      .targets.filter((t) => !t.outside)
      .map(({ name, x, y, blocked }) => ({
        name,
        x,
        y,
        blocked,
        hud: f.panels.some((r) => x > r.left && x < r.right && y > r.top && y < r.bottom),
      }));
    assert(
      inside.every((b) => !b.blocked && !b.hud),
      JSON.stringify(inside),
    );
    assert(f.vents.every(([a, b]) => a === b));
    if (f.wing) assert(f.wing[0] === f.wing[1]);
    assert.equal(f.drsScale, 1);
    assert(f.drawCalls > 0 && f.drawCalls <= 100);
    return {
      tick: f.tick,
      s: f.s,
      speed: f.speed,
      eye: f.eye,
      fov: f.fov,
      hood: f.hood,
      inside,
      wing: f.wing,
      vents: f.vents,
      drawCalls: f.drawCalls,
      triangles: f.triangles,
      ...wheels(f),
    };
  };
}
