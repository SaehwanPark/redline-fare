import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseTrack, reverseRoute } from '../../src/shared/circuit/track';
import { circuitTiles, edge } from '../../src/shared/circuit/ribbon';
import { roadsideGeometry } from '../../src/renderer/haruna-roadside';
import { grove, woodland } from '../../src/renderer/circuit-grove';
import { relief } from '../../src/renderer/circuit-relief';
import { treeForm } from '../../src/renderer/circuit-tree';

const bytes = readFileSync('public/circuits/haruna.json');
const hash = (value: Buffer | string) => createHash('sha256').update(value).digest('hex');
// Compare every floor and rail coordinate, segment id and triangle to 42A.
assert.equal(hash(bytes), '0accb401fe84c307ba5e195bd348a520cf87d3a4926cc67418f21ceaad8c95e5');
const track = parseTrack(JSON.parse(bytes.toString()), 'haruna');
assert.equal(
  hash(JSON.stringify(circuitTiles(track))),
  '21df9bac442bd5d40d4dddbb8722dff875a268598e03362f5fdde981bda398be',
);
assert.equal(
  hash(JSON.stringify(circuitTiles(reverseRoute(track)))),
  'bc48a4b48d3e0a3943ff044ac6a020ea2a64168f857e94571e4207c88c986047',
);

const field = relief(track);
const plants = grove(track, field);
// Index the two continuous outer edges. There is no segment across the valley
// from the last station back to the first.
const grid = new Map<number, number[]>();
const cell = (x: number, z: number) => Math.floor(x / 32) * 65536 + Math.floor(z / 32);
for (const side of [-1, 1]) {
  let x = 0,
    z = 0;
  for (const [i, p] of track.points.entries()) {
    const r = edge(p, side * 4);
    const nx = p.x + r * p.rx,
      nz = p.z + r * p.rz;
    if (i) {
      const dx = nx - x,
        dz = nz - z;
      for (let j = -1; j <= 1; j++)
        for (let k = -1; k <= 1; k++) {
          const key = cell(x + 32 * j, z + 32 * k);
          const list = grid.get(key) ?? [];
          list.push(x, z, dx, dz);
          grid.set(key, list);
        }
    }
    x = nx;
    z = nz;
  }
}
function clearance(x: number, z: number, r: number) {
  const nearby = grid.get(cell(x, z)) ?? [];
  let d = 28 * 28;
  for (let i = 0; i < nearby.length; i += 4) {
    const u = x - nearby[i]!,
      v = z - nearby[i + 1]!,
      dx = nearby[i + 2]!,
      dz = nearby[i + 3]!;
    const t = Math.max(0, Math.min(1, (u * dx + v * dz) / (dx * dx + dz * dz)));
    d = Math.min(d, (u - t * dx) ** 2 + (v - t * dz) ** 2);
  }
  return Math.sqrt(d) - r;
}
let count = 0,
  min = Infinity;
for (const species of woodland) {
  const form = treeForm(species),
    v = form.getAttribute('position');
  let radius = 0;
  for (let i = 0; i < v.count; i++) radius = Math.max(radius, Math.hypot(v.getX(i), v.getZ(i)));
  for (const {
    center: [x, , z],
    size,
  } of plants[species]) {
    const gap = clearance(x, z, radius * size[0]);
    assert(gap >= 0, species + ' intersects at ' + [x, z, gap].join('/'));
    min = Math.min(min, gap);
    count++;
  }
  form.dispose();
}

console.log('42A geometry identical, plant count / minimum rail gap', count, min.toFixed(3));
const fixtures = roadsideGeometry(track, field);
field.geometry.dispose();
console.log('valley houses', fixtures.houses);
assert(fixtures.houses >= 18);
let margin = Infinity;
for (const shape of [fixtures.metal, fixtures.glass, fixtures.film, fixtures.windows]) {
  const v = shape.getAttribute('position');
  for (let i = 0; i < v.count; i++) {
    const gap = clearance(v.getX(i), v.getZ(i), 0);
    margin = Math.min(margin, gap);
  }
  shape.dispose();
}
console.log('posts / mirrors / nearest edge', fixtures.posts, fixtures.mirrors, margin.toFixed(3));
assert(fixtures.posts > 800 && fixtures.mirrors >= 6 && margin > 0.045);
