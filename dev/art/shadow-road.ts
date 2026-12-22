// Cast against the render/physics strips, independently of the centreline
// search and the local projection used by the dynamic contact shadow.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import * as THREE from 'three';
import { CircuitShadow, shadowLift } from '../../src/renderer/circuit-shadow';
import { circuitTiles } from '../../src/shared/circuit/ribbon';
import {
  parseTrack,
  trackRotation,
  TrackPosition,
  type Track,
} from '../../src/shared/circuit/track';
import { VEHICLE_PRESET_ORDER, VEHICLE_PRESETS } from '../../src/shared/presets';
import { sourceRevision } from '../headless/revision';

function vertical(track: Track) {
  const triangles = Array.from({ length: track.points.length }, () => [] as THREE.Triangle[]);
  for (const { floor } of circuitTiles(track)) {
    const v = Float32Array.from(floor.xyz);
    for (let i = 0; i < floor.indices.length; i += 3) {
      const t = new THREE.Triangle();
      t.a.fromArray(v, floor.indices[i]! * 3);
      t.b.fromArray(v, floor.indices[i + 1]! * 3);
      t.c.fromArray(v, floor.indices[i + 2]! * 3);
      const index = floor.segments[Math.floor(i / 48)]!;
      triangles[index]!.push(t);
    }
  }
  const pos = new THREE.Vector3();
  const ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  return (p: THREE.Vector3, hint: number) => {
    ray.origin.copy(p);
    ray.origin.y += 1;
    let smallest = Infinity;
    for (let j = -4; j <= 4; j++) {
      const i = (hint + j + triangles.length) % triangles.length;
      for (const tri of triangles[i]!) {
        if (ray.intersectTriangle(tri.a, tri.b, tri.c, false, pos)) {
          const error = Math.abs(p.y - pos.y - shadowLift);
          if (error < 0.000001) return error;
          smallest = Math.min(error, smallest);
        }
      }
    }
    return smallest;
  };
}

function drive(id: 'gp' | 'north' | 'south') {
  const track = parseTrack(JSON.parse(readFileSync('public/circuits/' + id + '.json', 'utf8')), id);
  const compare = vertical(track);
  const loc = new TrackPosition(track, 0);
  const patch = new CircuitShadow();
  const car = new THREE.Object3D(),
    mesh = new THREE.Mesh(patch.geometry, new THREE.MeshBasicMaterial());
  const { geometry: g } = patch;
  const coords = g.getAttribute('position'),
    uv = g.getAttribute('uv'),
    index = g.index!;
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3(),
    probe = new THREE.Vector3();
  const rows: number[][] = [];
  const slivers: number[][] = [];
  let peak = 0,
    worst = 1,
    largest = 0,
    faces = 0,
    missing = 0;
  for (const [i, p] of track.points.entries()) {
    for (let lane = 0; lane < 7; lane++) {
      const variant = (lane + i) % VEHICLE_PRESET_ORDER.length;
      const preset = VEHICLE_PRESETS[VEHICLE_PRESET_ORDER[variant]!];
      const sign = lane % 2 ? -1 : 1;
      const width = sign < 0 ? p.left : p.right;
      const side =
        sign *
        (lane === 0 ? 0 : lane < 3 ? width - 1.6 : lane < 5 ? width + 0.4 : width + p.runoff - 0.3);
      car.position.set(p.x + side * p.rx, p.y + p.bank * side + 1, p.z + side * p.rz);
      car.quaternion.copy(trackRotation(p));
      car.rotateY(lane < 3 ? 0 : Math.sin(i) * 0.68);
      loc.update(car.position, i);
      mesh.scale.set(preset.halfWidthM * 2.8, 1, preset.halfLengthM * 2.48);
      const y = patch.update(mesh, car, loc);
      const delta = Math.abs(loc.index - i);
      assert(Math.min(delta, track.points.length - delta) <= 4);
      mesh.updateMatrix();
      assert.equal(mesh.position.y, y + shadowLift);
      const size = g.drawRange.count;
      assert(size % 3 === 0 && size <= index.count && Number.isFinite(size));
      let sum = 0,
        gap = 0;
      for (let j = 0; j < size; j += 3) {
        const l = index.getX(j),
          m = index.getX(j + 1),
          n = index.getX(j + 2);
        a.fromBufferAttribute(coords, l).applyMatrix4(mesh.matrix);
        b.fromBufferAttribute(coords, m).applyMatrix4(mesh.matrix);
        c.fromBufferAttribute(coords, n).applyMatrix4(mesh.matrix);
        const area =
          ((uv.getX(m) - uv.getX(l)) * (uv.getY(n) - uv.getY(l)) -
            (uv.getX(n) - uv.getX(l)) * (uv.getY(m) - uv.getY(l))) /
          2;
        if (Math.abs(area) < 1e-8) {
          // A triangle can collapse after Float32 quantisation. Keep it
          // out of the covered area but still check its projected centre.
          probe
            .addVectors(a, b)
            .add(c)
            .multiplyScalar(1 / 3);
          const distance = compare(probe, loc.index);
          assert(Number.isFinite(distance) && distance <= 0.00001);
          slivers.push([rows.length, j, area, distance]);
          continue;
        }
        for (const k of [l, m, n]) {
          assert(
            uv.getX(k) >= 0 && uv.getX(k) <= 1 && uv.getY(k) >= 0 && uv.getY(k) <= 1,
            String([id, i, k, uv.getX(k), uv.getY(k)]),
          );
          assert(Math.abs(coords.getX(k) + 0.5 - uv.getX(k)) < 1e-6);
          assert(Math.abs(0.5 - coords.getZ(k) - uv.getY(k)) < 1e-6);
        }
        probe
          .addVectors(a, b)
          .add(c)
          .multiplyScalar(1 / 3);
        const error = compare(probe, loc.index);
        gap = Math.max(gap, error);
        sum += area;
        faces++;
      }
      if (
        !Number.isFinite(gap) ||
        gap > 0.00001 ||
        sum <= 0 ||
        sum > 1.001 ||
        (lane < 3 && sum < 0.999)
      ) {
        if (missing++ < 8)
          console.error('check', id, i, lane, loc.index, size, sum, gap, side, p.runoff);
      }
      if (lane < 3) worst = Math.min(worst, sum);
      peak = Math.max(peak, gap);
      largest = Math.max(largest, sum);
      rows.push([i, lane, variant, loc.index, side, size, sum, gap]);
    }
  }
  console.log({ id, poses: rows.length, faces, peak, worst, largest, missing });
  g.dispose();
  mesh.material.dispose();
  return { id, rows, slivers, faces, peak, worst, largest, missing };
}
const courses = (['gp', 'north', 'south'] as const).map(drive);
const output = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/art/shadow-road';
mkdirSync(output, { recursive: true });
writeFileSync(
  join(output, 'shadow-road.json.gz'),
  gzipSync(JSON.stringify({ revision: sourceRevision(), courses })),
);
assert(courses.every((c) => !c.missing));
