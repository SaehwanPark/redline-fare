import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { CircuitShadow, shadowLift } from '../src/renderer/circuit-shadow';
import { parseTrack, TrackPosition } from '../src/shared/circuit/track';
import { ShadowDecal } from '../src/renderer/shadow-decal';
import lab from '../dev/circuit/lab.json';

it('holds the shadow against the rising South road at frames 564–566 of S6', () => {
  const track = parseTrack(JSON.parse(readFileSync('public/circuits/south.json', 'utf8')), 'south');
  const loc = new TrackPosition(track, 1703);
  const patch = new CircuitShadow();
  const mesh = new THREE.Mesh(patch.geometry, new THREE.MeshBasicMaterial());
  const car = new THREE.Object3D();
  mesh.scale.set(2.492, 1, 5.332);
  car.quaternion.set(0.069526, -0.447414, 0.033571, 0.890988).normalize();
  const old: number[] = [],
    actual: number[] = [];
  const position = patch.geometry.getAttribute('position');
  try {
    for (const xyz of [
      [-1149.3829345703125, 129.53868103027344, 667.5021362304688],
      [-1149.0338134765625, 129.60946655273438, 667.2408447265625],
      [-1148.6842041015625, 129.68019104003906, 666.9794921875],
    ]) {
      car.position.fromArray(xyz);
      loc.update(car.position);
      old.push(loc.height);
      const height = patch.update(mesh, car, loc);
      actual.push(car.position.y - height);
      expect(mesh.position.y).toBe(height + shadowLift);
      expect(mesh.geometry.drawRange.count).toBeGreaterThan(6);
      expect(mesh.geometry.getAttribute('position')).toBe(position);
    }
    expect(Math.abs(old[1]! - old[0]!)).toBeGreaterThan(0.05);
    expect(Math.abs(actual[1]! - actual[0]!)).toBeLessThan(0.001);
    expect(Math.abs(actual[2]! - actual[1]!)).toBeLessThan(0.001);
  } finally {
    mesh.material.dispose();
    mesh.geometry.dispose();
  }
});

it('uses the local bridge deck on both sides of the lap seam', () => {
  const track = parseTrack(lab, 'lab');
  const n = track.points.length;
  const patch = new CircuitShadow();
  const mesh = new THREE.Mesh(patch.geometry, new THREE.MeshBasicMaterial());
  const car = new THREE.Object3D();
  const loc = new TrackPosition(track, 0);
  mesh.scale.set(2.8, 1, 5.5);
  try {
    for (const start of [0, 180]) {
      for (let k = -10; k <= 10; k++) {
        Object.assign(track.points[(k + start + n) % n]!, {
          x: 0,
          y: start ? 7 : 0,
          z: -k * 3,
          rx: 1,
          rz: 0,
          bank: 0,
          grade: 0,
        });
      }
    }
    for (const start of [180, 0, 180])
      for (const z of [1.5, 0, -1.5]) {
        const height = start ? 7 : 0;
        car.position.set(0, height + 1, z);
        loc.update(car.position, start);
        expect(patch.update(mesh, car, loc)).toBe(height);
        const pos = mesh.geometry.getAttribute('position'),
          index = mesh.geometry.index!;
        expect(mesh.geometry.drawRange.count).toBeGreaterThan(0);
        for (let i = 0; i < mesh.geometry.drawRange.count; i++)
          expect(pos.getY(index.getX(i))).toBe(0);
      }
  } finally {
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
});

it('clips a triangle to the texture and discards stale faces on the next frame', () => {
  const patch = new ShadowDecal(1);
  const a = new THREE.Vector3(-3, 0, 2),
    b = new THREE.Vector3(3, 0, 2),
    c = new THREE.Vector3(0, 1, -2);
  patch.start();
  patch.triangle(a, b, c);
  patch.finish();
  const g = patch.geometry;
  try {
    expect(g.drawRange.count).toBe(6);
    const coords = g.getAttribute('uv');
    for (let i = 0; i < 4; i++) {
      expect([0, 1]).toContain(coords.getX(i));
      expect([0, 1]).toContain(coords.getY(i));
    }
    patch.start();
    patch.triangle(a, a, a);
    patch.finish();
    expect(g.drawRange.count).toBe(0);
  } finally {
    g.dispose();
  }
});

it('keeps all seven intersections and the road plane for a banked triangle', () => {
  const patch = new ShadowDecal(1);
  const vertex = (x: number, z: number) => new THREE.Vector3(x, 2 * x + z + 3, z);
  const geometry = patch.geometry;
  try {
    patch.start();
    patch.triangle(vertex(-1, 0), vertex(0.25, -1), vertex(0.75, 1));
    patch.finish();
    const pos = geometry.getAttribute('position');
    const uv = geometry.getAttribute('uv');
    const outline = [
      [0.5, 0.5],
      [-0.125, 0.5],
      [-0.5, 2 / 7],
      [-0.5, -0.4],
      [-0.375, -0.5],
      [0.375, -0.5],
      [0.5, 0],
    ] as const;
    expect(geometry.drawRange.count).toBe(15);
    for (const [i, [x, z]] of outline.entries()) {
      expect(pos.getX(i)).toBeCloseTo(x, 6);
      expect(pos.getZ(i)).toBeCloseTo(z, 6);
      expect(pos.getY(i)).toBeCloseTo(vertex(x, z).y, 6);
      expect(uv.getX(i)).toBeCloseTo(x + 0.5, 6);
      expect(uv.getY(i)).toBeCloseTo(0.5 - z, 6);
    }
  } finally {
    geometry.dispose();
  }
});

it('measures the surface below an uncompressed tyre on both sides of a crest', () => {
  const track = parseTrack(lab, 'lab');
  const i = 5;
  const a = track.points[i]!;
  const car = new THREE.Object3D();
  car.position.set(a.x, a.y + 1, a.z);
  const loc = new TrackPosition(track, i);
  loc.update(car.position);
  const patch = new CircuitShadow();
  const shadow = new THREE.Mesh(patch.geometry, new THREE.MeshBasicMaterial());
  const normal = new THREE.Vector3(),
    up = new THREE.Vector3(0, 1, 0);
  const center = new THREE.Vector3();
  try {
    patch.update(shadow, car, loc, true);
    for (const j of [i - 1, i + 1]) {
      const b = track.points[j]!;
      center.set(
        (Math.fround(a.x) + Math.fround(b.x)) / 2,
        0.2 + (Math.fround(a.y) + Math.fround(b.y)) / 2,
        (Math.fround(a.z) + Math.fround(b.z)) / 2,
      );
      const distance = patch.grid.distance(center, up, normal);
      expect(normal.y).toBeGreaterThan(0.95);
      expect(distance).toBeCloseTo(0.2 * normal.y, 5);
    }
    expect(patch.grid.distance(center.set(1e6, 2e6, 3e6), up, normal)).toBe(Infinity);
  } finally {
    shadow.material.dispose();
    shadow.geometry.dispose();
  }
});
