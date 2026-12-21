import { DataTexture, FloatType, RGBAFormat } from 'three';
import { attribute, dot, ivec2, mix, step, textureLoad, vec4 } from 'three/tsl';
import type { Track } from '../shared/circuit/track';

// The tyre projects onto the closest centreline segment. A linear interpolation
// between painted edge vertices misses that boundary by 13 cm in GP's Arena.
// Keep the Rapier triangles, and project each fragment in metres relative to
// its segment. Four stations cover the face and its two adjoining projections.
const columns = 128;
export function stationTable({ points }: Track) {
  const width = columns * 8;
  const height = Math.ceil(points.length / columns);
  const data = new Float32Array(width * height * 4);
  for (const [i, origin] of points.entries()) {
    for (let k = 0; k < 4; k++) {
      const p = points[(i + k - 1 + points.length) % points.length]!;
      // Widths are positive. Store the two segment flags in their signs.
      data.set(
        [
          p.x - origin.x,
          p.y - origin.y,
          p.z - origin.z,
          p.bank,
          p.rx,
          p.rz,
          p.kerb ? -p.left : p.left,
          p.concrete ? -p.right : p.right,
        ],
        i * 32 + k * 8,
      );
    }
  }
  const table = new DataTexture(data, width, height, RGBAFormat, FloatType);
  table.needsUpdate = true;
  return table;
}

export function pavementBoundary(table: DataTexture) {
  const local = attribute('station', 'vec4');
  const index = local.w.round();
  const row = index.div(columns).floor();
  const column = index.sub(row.mul(columns)).mul(8);
  const load = (k: number) => textureLoad(table, ivec2(column.add(k).toInt(), row.toInt()), 0);
  const nodes = [0, 2, 4, 6].map((k) => ({ point: load(k), frame: load(k + 1) }));
  function project(k: number) {
    const a = nodes[k]!,
      b = nodes[k + 1]!;
    const d = b.point.xz.sub(a.point.xz);
    const length2 = dot(d, d);
    const raw = dot(local.xz.sub(a.point.xz), d).div(length2);
    const t = raw.clamp(0, 1);
    const centre = mix(a.point, b.point, t);
    const residual = local.xyz.sub(centre.xyz);
    const side = dot(residual.xz, mix(a.frame.xy, b.frame.xy, t));
    const height = residual.y.sub(centre.w.mul(side));
    const widths = mix(a.frame.zw.abs(), b.frame.zw.abs(), t);
    const width = mix(widths.x, widths.y, step(0, side));
    // Compare squared distances relative to a shared endpoint. At a
    // nearly tangential join, subtracting two ~50 m² distances in float32
    // rounds away the change in segment (and the beginning of a kerb).
    const relative = (end: number) => {
      const u = t.sub(end);
      return u
        .mul(u.sub(raw.sub(end).mul(2)))
        .mul(length2)
        .add(height.mul(height));
    };
    return {
      t,
      relative,
      mask: vec4(0, side.abs().sub(width), step(a.frame.z, 0), step(a.frame.w, 0)),
    };
  }
  const last = project(0),
    here = project(1),
    next = project(2);
  const before = mix(
    last.relative(1).sub(here.relative(0)),
    0,
    step(1, last.t).mul(step(here.t, 0)),
  );
  const after = mix(
    next.relative(0).sub(here.relative(1)),
    0,
    step(1, here.t).mul(step(next.t, 0)),
  );
  const first = mix(here.mask, last.mask, step(before, 0));
  const nearest = mix(next.mask, first, step(before.min(0), after));
  return { beyond: nearest.y, kerb: nearest.z, concrete: nearest.w };
}
