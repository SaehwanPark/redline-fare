import { driveways } from '../../src/renderer/driveways';
import { throughNodes } from '../../src/shared/street-paint';
import type { BufferGeometry } from 'three';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { PHILLY_GRAPH as graph, PHILLY_WORLD_LAYOUT as layout } from '../../src/data/philly-city';
import { streets } from '../../src/shared/street-border';
import { railGeometry } from '../../src/renderer/embedded-track';
import { highwayShoulders } from '../../src/renderer/roadway';
import { laneStamps, paintGeometry } from '../../src/renderer/paint-film';
import { holeGeometry } from '../../src/renderer/street-damage';
import { sourceRevision } from '../headless/revision';
import { surveyAsphalt, extent, near, intersection, intersections, signed } from './asphalt-audit';

const street = layout.street!;
const rails = streets(graph).filter((e) => e.surface === 'trolley_rail');
const paint = [...street.borders.paint, ...highwayShoulders(graph), ...laneStamps(street.lanes)];
const beds = layout.surfacePads.filter((e) => e.surface === 'trolley_rail');
const holes = layout.potholes!;

function triangles(g: BufferGeometry) {
  const position = g.getAttribute('position');
  const idx = g.getIndex()!;
  const xyz = (j: number) => {
    const i = idx.getX(j);
    return { x: position.getX(i), z: position.getZ(i), y: position.getY(i), i };
  };
  const cells = [];
  for (let i = 0; i < idx.count; i += 3) {
    const points = [xyz(i), xyz(i + 1), xyz(i + 2)];
    const area = -signed(points);
    assert(area > 0, 'flipped or collapsed at ' + JSON.stringify(points));
    cells.push({ ...extent(points), area, corner: points[0]! });
  }
  return cells;
}
type Cells = ReturnType<typeof triangles>;

function cuts(cells: Cells, steel: Cells) {
  const overlap = [];
  for (const [i, p] of cells.entries()) {
    for (const s of steel) {
      if (!near(p, s)) continue;
      const area = intersection(p.p, s.p);
      if (area > 1e-7) overlap.push({ triangle: i, steel: s.corner.i, area });
    }
  }
  return overlap;
}

// Measure the *packed* steel faces independent of the road clipping
// code. Each strip is bounded by a groove and a dark outer shoulder.
function surveyTracks() {
  const g = railGeometry(rails);
  const geo = triangles(g);
  const steel = g.getAttribute('steel');
  const bands = geo.filter((t) => steel.getX(t.corner.i) >= 0);
  assert.equal(intersections(geo).length, 0);
  const sections = rails.map((r) => {
    const pad = beds.find((p) => p.id === 'pad_' + r.id)!;
    const here = geo.filter(
      (p) => p.z0 >= pad.centerZ - pad.halfLengthZ && p.z1 <= pad.centerZ + pad.halfLengthZ,
    );
    for (const p of here) {
      assert(p.x0 >= pad.centerX - pad.halfWidthX - 0.0001);
      assert(p.x1 <= pad.centerX + pad.halfWidthX + 0.0001);
    }
    const area = here.reduce((n, p) => n + p.area, 0);
    assert(Math.abs(area - 4 * pad.halfWidthX * pad.halfLengthZ) < 0.002);
    const edge = here.filter((p) => Math.abs(steel.getX(p.corner.i) - 0.71) < 0.001);
    const sorted = [...new Set(edge.map((p) => p.x0))].sort((a, b) => a - b);
    assert.equal(sorted.length, 4);
    const xs = sorted.map((left, j) => {
      const face = edge.find((p) => p.x0 === left)!;
      return j % 2 ? left : face.x1;
    });
    const gauge = [0, 2].map((j) => xs[j + 1]! - xs[j]!);
    const offset = [0, 2].map((j) => Math.abs((xs[j + 1]! + xs[j]!) / 2 - pad.centerX));
    for (const m of gauge) assert(Math.abs(m - 1.588) < 0.0001);
    for (const m of offset) assert(Math.abs(m - r.lanes[0]!.lateralOffsetM) < 0.0001);
    return { pad, xs, gauge, offset, area };
  });
  const all = paintGeometry(paint, []);
  const film = paintGeometry(paint, rails);
  const old = triangles(all),
    made = triangles(film);
  const raw = cuts(old, bands),
    masked = cuts(made, bands);
  const overlaps = intersections(made).map(({ a, b, area }) => ({
    a: made[a]!.corner,
    b: made[b]!.corner,
    area,
  }));
  const total = (arr: { area: number }[]) => arr.reduce((s, x) => s + x.area, 0);
  const removed = total(old) - total(made);
  console.log(
    'paint',
    paint.length,
    made.length,
    'steel',
    raw.length,
    masked.length,
    'removed area',
    removed,
    'intersection area',
    total(raw),
    'paint overlaps',
    overlaps.length,
    total(overlaps),
  );
  assert(raw.length > 0);
  assert.equal(masked.length, 0);
  assert.equal(overlaps.length, 0);
  assert(Math.abs(removed - total(raw)) < 0.001);
  g.dispose();
  all.dispose();
  film.dispose();
  return { sections, triangles: made.length, removed, raw, masked, overlaps };
}

function surveyHoles() {
  const g = holeGeometry(holes);
  const dims = g.getAttribute('hole');
  const cells = triangles(g);
  const result = holes.map((h) => {
    const here = cells.filter((t) => Math.hypot(t.corner.x - h.x, t.corner.z - h.z) < 0.0001);
    assert.equal(here.length, 96);
    const samples = [];
    for (const face of here) {
      assert(Math.abs(dims.getX(face.corner.i) - h.radiusM) < 1e-6);
      assert(Math.abs(dims.getY(face.corner.i) - h.depthM) < 1e-6);
      const a = face.p[1]!,
        b = face.p[2]!;
      samples.push(
        Math.hypot(a.x - h.x, a.z - h.z),
        Math.hypot((a.x + b.x) / 2 - h.x, (a.z + b.z) / 2 - h.z),
      );
    }
    const error = Math.max(...samples.map((x) => Math.abs(x - h.radiusM)));
    assert(error < 0.001);
    return { hole: h, previous: h.radiusM * (1 - Math.cos(Math.PI / 10)), error, samples };
  });
  g.dispose();
  console.log(
    'rim',
    result.length,
    Math.max(...result.map((h) => h.previous)),
    Math.max(...result.map((h) => h.error)),
  );
  return result;
}

const entries = driveways(graph, layout, throughNodes(graph, streets(graph)));
const approach = triangles(paintGeometry(entries, []));
const surface = surveyAsphalt(graph, true);
const paved = surface.faces.map((f) => extent(f.polygon));
const blocked = approach.filter((p) =>
  paved.some((q) => near(p, q) && intersection(p.p, q.p) > 1e-7),
);
console.log('driveway slabs', entries.length, 'on roads', blocked.length);
assert.equal(blocked.length, 0);
assert.equal(intersections(approach).length, 0);
assert(entries.length > 0 && entries.every((p) => p.center[1] + p.size[1] / 2 < 0.002));
const data = {
  entries,
  revision: sourceRevision(),
  original: surveyAsphalt(graph, false),
  deck: surface,
  holes: surveyHoles(),
  track: surveyTracks(),
};
const dest = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/art/paint';
mkdirSync(dest, { recursive: true });
writeFileSync(join(dest, 'street-surfaces.json.gz'), gzipSync(JSON.stringify(data)));
