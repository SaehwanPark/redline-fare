import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { parseTrack, type Track } from '../../src/shared/circuit/track';
import { roadGeometry } from '../../src/renderer/circuit-road';
import { circuitTiles, edge } from '../../src/shared/circuit/ribbon';
import { instanceCellSize } from '../../src/renderer/nearby-instances';
import { grove, woodland } from '../../src/renderer/circuit-grove';
import { treeForm } from '../../src/renderer/circuit-tree';
import { relief } from '../../src/renderer/circuit-relief';
import { cuttings } from '../../src/renderer/circuit-cut';
import type { Disposable } from '../../src/renderer/mesh-batch';
import {
  canopyFadeEnd,
  rootCullDistance,
  forestRadius,
  forestRegions,
} from '../../src/renderer/circuit-landscape';
import { roadVolume } from './track-clearance';
import { checkPlanes, checkRibbon } from './terrain-planes';
import { sourceRevision } from '../headless/revision';

type Point = { x: number; z: number };
function gap(a: Point, b: Point, p: Point) {
  const dx = b.x - a.x,
    dz = b.z - a.z;
  const u = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(p.x - a.x - u * dx, p.z - a.z - u * dz);
}

// Test the enclosing cylinder of every actual form against every
// potentially overlapping wall, even above and below a crossing.
function railGap({ points }: Track) {
  const grid = new Map<number, [Point, Point][]>();
  for (const side of [-1, 1]) {
    const rail = points.map((p) => ({
      x: p.x + p.rx * edge(p, side * 4),
      z: p.z + p.rz * edge(p, side * 4),
    }));
    for (const [i, a] of rail.entries()) {
      const b = rail[(i + 1) % rail.length]!;
      for (
        let x = Math.floor((Math.min(a.x, b.x) - 32) / 32);
        x <= Math.floor((Math.max(a.x, b.x) + 32) / 32);
        x++
      ) {
        for (
          let z = Math.floor((Math.min(a.z, b.z) - 32) / 32);
          z <= Math.floor((Math.max(a.z, b.z) + 32) / 32);
          z++
        ) {
          const key = x * 65536 + z;
          const list = grid.get(key);
          if (!list) grid.set(key, [[a, b]]);
          else list.push([a, b]);
        }
      }
    }
  }
  return (p: Point) => {
    const near = grid.get(Math.floor(p.x / 32) * 65536 + Math.floor(p.z / 32));
    let d = 32;
    if (near) for (const [a, b] of near) d = Math.min(d, gap(a, b, p));
    return d;
  };
}

function groundStudy(
  track: Track,
  geo: THREE.BufferGeometry,
  probe: ReturnType<typeof roadVolume>,
  solid: boolean,
) {
  const idx = geo.index!,
    pos = geo.getAttribute('position');
  const open = new Map<number, [number, number]>();
  const face = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < idx.count; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = idx.getX(i + j),
        b = idx.getX(i + ((j + 1) % 3));
      face[j]!.fromBufferAttribute(pos, a);
      if (!solid) continue;
      if (!open.delete(b * pos.count + a)) {
        assert(!open.has(a * pos.count + b), 'Folded edge');
        open.set(a * pos.count + b, [a, b]);
      }
    }
    const hit = probe(face);
    if (hit) throw Error(JSON.stringify({ i, hit, face }));
  }
  // Edges without a mate are allowed only outside the visible valley.
  let border = Infinity;
  for (const [i, j] of open.values()) {
    const a = { x: pos.getX(i), z: pos.getZ(i) },
      b = { x: pos.getX(j), z: pos.getZ(j) };
    for (const p of track.points) border = Math.min(border, gap(a, b, p));
  }
  if (solid) assert(open.size > 0 && border > 750, 'Terrain opening at ' + border);
  return {
    triangles: idx.count / 3,
    exposed: solid ? open.size : null,
    border: solid ? border : null,
  };
}

const planes: { id: string; ground: string; checks: ReturnType<typeof checkPlanes>[] }[] = [];
const ribbons: { id: string; checks: ReturnType<typeof checkRibbon>[] }[] = [];
function inspect(track: Track) {
  const road = roadGeometry(track, circuitTiles(track), true);
  ribbons.push({ id: track.id, checks: [checkRibbon(road, 0), checkRibbon(road, 2)] });
  road.dispose();
  const field = relief(track);
  const slopes = cuttings(track, field);
  for (const [ground, geo] of [
    ['land', field.geometry],
    ['cut', slopes],
  ] as const) {
    const checks = [checkPlanes(geo, 0), checkPlanes(geo, 2)];
    planes.push({ id: track.id, ground, checks });
  }
  const populations = grove(track, field);
  const probe = roadVolume(track);
  const gap = railGap(track);
  const changes = track.points.map(() => ({ groups: 0, instances: 0 }));
  const stands = woodland.map((species) => {
    const form = treeForm(species),
      v = form.getAttribute('position');
    let radial = 0,
      top = 0;
    for (let i = 0; i < v.count; i++) {
      radial = Math.max(radial, Math.hypot(v.getX(i), v.getZ(i)));
      top = Math.max(top, v.getY(i));
    }
    const layer = forestRegions();
    const scene = new THREE.Scene();
    const resources: Disposable[] = [];
    layer.plants(
      scene,
      species,
      populations[species],
      form,
      new THREE.MeshBasicMaterial(),
      resources,
    );
    const groups = scene.children.filter(
      (o): o is THREE.InstancedMesh => o instanceof THREE.InstancedMesh,
    );
    const capacity = groups.reduce((total, p) => total + p.count, 0);
    assert.equal(capacity, populations[species].length);
    let peak = 0;
    const previous = groups.map(() => false);
    for (const [i, point] of track.points.entries()) {
      layer.update(point.x, point.z);
      for (const [j, group] of groups.entries()) {
        if (i && previous[j] !== group.visible) {
          changes[i]!.instances += group.count;
          changes[i]!.groups++;
        }
        previous[j] = group.visible;
      }
      let active = 0,
        count = 0;
      for (const group of groups)
        if (group.visible) {
          active += group.count;
          count++;
        }
      assert(count <= 4);
      peak = Math.max(peak, active);
    }
    assert(peak <= capacity);
    for (const asset of resources) asset.dispose();
    assert(radial <= 0.46);
    let closest = Infinity,
      first = null,
      width = 0,
      height = 0;
    for (const plant of populations[species]) {
      const [x, , z] = plant.center,
        r = radial * plant.size[0];
      assert.equal(plant.size[0], plant.size[2]);
      width = Math.max(width, r);
      height = Math.max(height, top * plant.size[1]);
      const d = gap({ x, z }) - r;
      assert(field.closest(x, z).d > r);
      if (d < closest) {
        closest = d;
        first = { x, z, r };
      }
    }
    assert(closest > 0, JSON.stringify({ species, closest, first }));
    assert(
      forestRadius * instanceCellSize - 20 >= rootCullDistance,
      'Root still visible at cell boundary',
    );
    assert(rootCullDistance - width >= canopyFadeEnd, 'Cutout switched before fade');
    return {
      species,
      capacity,
      peak,
      count: populations[species].length,
      closest,
      first,
      width,
      height,
      groups: groups.length,
    };
  });
  const switches = [];
  const cell = (n: number) => Math.round(n / instanceCellSize);
  for (const [i, change] of changes.entries()) {
    if (!change.groups) continue;
    const p = track.points[i]!,
      a = track.points[i - 1]!;
    const axis = cell(a.x) !== cell(p.x) ? 'x' : 'z';
    const d = p[axis] - a[axis];
    if (Math.abs(d) < 1.68) continue;
    const u = ((Math.max(cell(p[axis]), cell(a[axis])) - 0.5) * instanceCellSize - a[axis]) / d;
    assert(u >= 0 && u <= 1);
    switches.push({ s: a.s + u * (p.s - a.s), ...change });
  }
  switches.sort((a, b) => b.instances - a.instances);
  assert(switches.length > 0);
  return {
    id: track.id,
    switches,
    stands,
    land: groundStudy(track, field.geometry, probe, true),
    cut: groundStudy(track, slopes, probe, false),
  };
}
const results = ['gp', 'north', 'south'].map((id) => {
  const row = inspect(
    parseTrack(JSON.parse(readFileSync('public/circuits/' + id + '.json', 'utf8')), id),
  );
  console.log(
    id,
    row.land,
    row.cut,
    row.stands.map((s) => [s.species, s.count, s.closest]),
  );
  return row;
});
const out = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/art/forest';
mkdirSync(out, { recursive: true });
writeFileSync(
  join(out, 'planes.json'),
  JSON.stringify({ revision: sourceRevision(), planes, ribbons }),
);
writeFileSync(join(out, 'forest.json'), JSON.stringify({ revision: sourceRevision(), results }));
