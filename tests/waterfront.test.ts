import * as THREE from 'three';
import { MeshBatch } from '../src/renderer/mesh-batch';
import { clubGeometry } from '../src/renderer/boathouses';
import { friendshipGate } from '../src/renderer/friendship-gate';
import { portico } from '../src/renderer/portico';
import { expect, it } from 'vitest';
import { PHILLY_GRAPH as graph, PHILLY_WORLD_LAYOUT as city } from '../src/data/philly-city';
import { riverPlane, perimeter } from '../src/renderer/quay';
import { inRoad, streets } from '../src/shared/street-border';
import { waterfront } from '../src/shared/waterfront';

const zone = city.waterZones![0]!;
const banks = city.street!.rivers[0]!;
const edges = streets(graph);

it('cuts a dry path through every bridge and the diagonal ramp, excluding partitions inside the river', () => {
  const { walls, cells } = banks;
  expect(cells).toHaveLength(11);
  const wet = (x: number, z: number) =>
    cells.some((cell) =>
      cell.every((a, i) => {
        const b = cell[(i + 1) % cell.length]!;
        return (x - a.x) * (b.z - a.z) < (z - a.z) * (b.x - a.x);
      }),
    );
  expect(wet(zone.x, -460)).toBe(true);
  expect(wet(zone.x, -420)).toBe(false);
  for (const w of walls) {
    const nx = Math.cos(w.yawRad),
      nz = -Math.sin(w.yawRad);
    for (const t of [-0.9, 0, 0.9]) {
      const x = w.centerX - t * nz * w.halfLengthZ,
        z = w.centerZ + t * nx * w.halfLengthZ;
      expect(inRoad(edges, x, z, 0.5)).toBe(false);
      expect(wet(x + nx, z + nz)).toBe(false);
      expect(wet(x - nx, z - nz)).toBe(true);
    }
  }
  // A road endpoint inside a small lake must not leave a solid wall
  // between neighbouring clipped cells.
  const partial = waterfront(zone, [edges.find((e) => e.index === 16)!]);
  expect(partial.cells.length).toBeGreaterThan(1);
  for (const w of partial.walls) {
    const { centerX: x, centerZ: z } = w;
    expect(
      Math.abs(x - zone.x) > zone.halfWidthX - 0.01 ||
        Math.abs(z - zone.z) > zone.halfLengthZ - 0.01 ||
        (x <= zone.x + 0.01 && Math.abs(z + 420) < 16.21),
    ).toBe(true);
  }
});

it('meets every visible shoreline edge at both ends and covers each coping with one solid', () => {
  const g = riverPlane(zone, banks.cells);
  const positions = g.getAttribute('position'),
    normal = g.getAttribute('normal');
  const vertices = Array.from({ length: positions.count }, (_, i) => {
    expect(normal.getY(i)).toBeCloseTo(1);
    return [
      zone.x + 2 * zone.halfWidthX * positions.getX(i),
      zone.z + 2 * zone.halfLengthZ * positions.getZ(i),
    ] as const;
  });
  g.dispose();
  const joints = new Map<string, number>();
  for (const w of banks.walls) {
    expect(city.walls).toContain(w);
    for (const side of [-1, 1]) {
      const x = w.centerX + Math.sin(w.yawRad) * w.halfLengthZ * side,
        z = w.centerZ + Math.cos(w.yawRad) * w.halfLengthZ * side;
      expect(vertices.some(([u, v]) => Math.hypot(x - u, z - v) < 0.0001)).toBe(true);
      const key = x.toFixed(4) + '/' + z.toFixed(4);
      joints.set(key, (joints.get(key) ?? 0) + 1);
    }
    let volume = 0;
    for (const part of perimeter([w])) {
      const [width, h, length] = part.size,
        [x, y, z] = part.center;
      expect(width).toBe(2 * w.halfWidthX);
      expect(part.yaw).toBe(w.yawRad);
      const t = Math.hypot(x - w.centerX, z - w.centerZ);
      expect(t + length / 2).toBeLessThanOrEqual(w.halfLengthZ + 1e-6);
      expect(y + h / 2).toBeLessThanOrEqual(w.heightM + 1e-6);
      expect(y - h / 2).toBeGreaterThanOrEqual(-1e-6);
      volume += width * h * length;
    }
    expect(volume).toBeCloseTo(4 * w.halfWidthX * w.halfLengthZ * w.heightM, 6);
  }
  expect([...joints.values()].every((n) => n === 2)).toBe(true);
});

it('keeps the Chinatown crossing and five boathouse gaps open', () => {
  const parts = city.walls.filter((w) => w.fixture === 'masonry');
  const pillars = parts.filter((w) => w.id.startsWith('lm_chinatown_gate'));
  expect(pillars).toHaveLength(2);
  for (const w of pillars)
    expect(inRoad(edges, w.centerX, w.centerZ, w.halfWidthX + 1)).toBe(false);
  const houses = parts
    .filter((w) => w.id.startsWith('lm_boathouse_row'))
    .sort((a, b) => a.centerZ - b.centerZ);
  expect(houses).toHaveLength(6);
  for (let i = 1; i < houses.length; i++) {
    const a = houses[i - 1]!,
      b = houses[i]!;
    expect(b.centerZ - a.centerZ - a.halfLengthZ - b.halfLengthZ).toBeGreaterThan(4);
  }
});

it('puts the visible triangles on each solid face at bumper, sill and roof height', () => {
  for (const type of ['chinatown_gate', 'boathouse_row', 'art_museum', 'station_30th']) {
    const lm = city.landmarks!.find((l) => l.kind === type)!;
    const wall = new MeshBatch(),
      glow = new MeshBatch();
    if (type === 'chinatown_gate') friendshipGate(lm, wall, glow);
    const hall = type === 'art_museum' || type === 'station_30th';
    const geo = hall
      ? portico(lm, glow)
      : type === 'boathouse_row'
        ? clubGeometry(lm, glow)
        : wall.build();
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
    mesh.rotation.y = lm.yawRad;
    mesh.position.set(lm.x, 0, lm.z);
    mesh.updateMatrixWorld();
    expect(lm.hasCollider).toBe(hall);
    const walls = hall
      ? [{ ...lm, centerX: lm.x, centerZ: lm.z }]
      : city.walls.filter((w) => w.id.startsWith(lm.id + '_'));
    expect(walls.length).toEqual(hall ? 1 : type === 'chinatown_gate' ? 2 : 6);
    for (const w of walls) {
      const ray = new THREE.Raycaster();
      const q = mesh.quaternion;
      for (const y of [0.32, 0.91, 1.39, 1.82]) {
        for (const side of [-1, 1])
          for (const t of [-0.98, -0.54, 0, 0.54, 0.98]) {
            for (const zFace of [false, true]) {
              const x = (zFace ? t : side) * w.halfWidthX;
              const z = (zFace ? side : t) * w.halfLengthZ;
              const dir = new THREE.Vector3(
                zFace ? 0 : -side,
                0,
                zFace ? -side : 0,
              ).applyQuaternion(q);
              const origin = new THREE.Vector3(x, y, z)
                .applyQuaternion(q)
                .add(new THREE.Vector3(w.centerX, 0, w.centerZ))
                .sub(dir);
              ray.set(origin, dir);
              const [hit] = ray.intersectObject(mesh);
              expect(Math.abs(1 - (hit?.distance ?? 0)), w.id).toBeLessThan(0.002);
            }
          }
      }
    }
    if (hall) {
      const p = geo.getAttribute('position');
      let corners = 0;
      for (let i = 0; i < p.count; i++) {
        if (Math.abs(p.getY(i) - 0.009) > 1e-6) continue;
        corners++;
        const a = mesh.localToWorld(new THREE.Vector3().fromBufferAttribute(p, i));
        expect(inRoad(edges, a.x, a.z, 1)).toBe(false);
        expect(geo.getAttribute('normal').getY(i)).toBe(1);
      }
      expect(corners).toBe(24);
    }
    geo.dispose();
    mesh.material.dispose();
  }
});
