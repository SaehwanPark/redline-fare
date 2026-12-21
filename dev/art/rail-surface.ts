import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import RAPIER from '@dimforge/rapier3d-compat';
import { HeadlessSimulation } from '../../src/core/simulation';
import { circuitLayout, parseTrack, type Track } from '../../src/shared/circuit/track';
import { edge, rise } from '../../src/shared/circuit/ribbon';
import { sourceRevision } from '../headless/revision';
import { railError } from './rail-distance';

const seed = 71;
const radius = 0.06;
const rot = { x: 0, y: 0, z: 0, w: 1 };
const levels = [0.18, 0.61, 1.01];
const gaps = [-0.004, 0.01];

async function study(track: Track) {
  const sim = await HeadlessSimulation.create({ layout: circuitLayout(track, 0), seed });
  try {
    const rig = sim['rig'];
    const rails = Array.from(rig['colliderMeta'])
      .filter(([, m]) => m.kind === 'wall')
      .map(([handle]) => rig['world'].getCollider(handle));
    const probe = new RAPIER.Ball(radius);
    const rows = [];
    for (const side of [-1, 1]) {
      const rim = track.points.map((p) => ({
        x: p.x + p.rx * edge(p, side * 4),
        z: p.z + p.rz * edge(p, side * 4),
        y: p.y + rise(p, side * 4),
      }));
      for (const [i, a] of rim.entries()) {
        const p = track.points[i]!,
          b = track.points.at(i - 1)!;
        const seam = (['x', 'z'] as const).some(
          (q) => Math.floor(p[q] / 200) !== Math.floor(b[q] / 200),
        );
        rig['terrain']!.update(a.x, a.z);
        const active = rails.filter((k) => k.parent()?.isEnabled());
        const hash = createHash('sha256');
        let count = 0,
          maxPoint = 0,
          maxGap = 0,
          minClear = Infinity,
          maxOverlap = -Infinity;
        // Sample every station and both adjoining faces at the 200 m
        // transitions. Displace along the segment normal into the road.
        for (const offset of seam ? [-0.36, -0.012, 0, 0.012, 0.36] : [0]) {
          const sign = offset < 0 ? -1 : 1;
          const dest = rim[(i + sign + rim.length) % rim.length]!;
          const length = Math.hypot(dest.x - a.x, dest.z - a.z);
          assert(length > Math.abs(offset));
          const t = Math.abs(offset) / length;
          const nx = ((side * (dest.z - a.z)) / length) * sign,
            nz = ((-side * (dest.x - a.x)) / length) * sign;
          const x = a.x + (dest.x - a.x) * t,
            z = a.z + (dest.z - a.z) * t,
            y = a.y + (dest.y - a.y) * t;
          for (const h of levels)
            for (const gap of gaps) {
              const v = { x: x + nx * (radius + gap), y: y + h, z: z + nz * (radius + gap) };
              // In a concave corner the neighbouring face may be closer
              // than the chosen normal suggests. Use its actual distance.
              const expected = railError(track, i, side, v) - radius;
              let patch = null;
              for (const wall of active) {
                const candidate = wall.contactShape(probe, v, rot, 0.025);
                if (candidate && (!patch || candidate.distance < patch.distance)) patch = candidate;
              }
              if (!patch) throw Error('Missing rail ' + [track.id, i, side, offset, h, gap]);
              const error = railError(track, i, side, patch.point1);
              if (expected > 0) minClear = Math.min(minClear, patch.distance);
              else maxOverlap = Math.max(maxOverlap, patch.distance);
              maxPoint = Math.max(maxPoint, error);
              maxGap = Math.max(maxGap, Math.abs(patch.distance - expected));
              hash.update(
                JSON.stringify([offset, h, gap, v, patch.point1, expected, patch.distance]),
              );
              count++;
            }
        }
        assert(
          minClear > 0 && maxOverlap < 0 && maxPoint <= 0.002 && maxGap <= 0.002,
          JSON.stringify({ id: track.id, i, side, minClear, maxOverlap, maxGap, maxPoint }),
        );
        rows.push({
          i,
          side,
          seam,
          count,
          minClear,
          maxOverlap,
          maxPoint,
          maxGap,
          sha256: hash.digest('hex'),
        });
      }
    }
    return { id: track.id, rows };
  } finally {
    sim.dispose();
  }
}
const runs = [];
for (const id of ['gp', 'north', 'south']) {
  const track = parseTrack(JSON.parse(readFileSync('public/circuits/' + id + '.json', 'utf8')), id);
  const campaign = await study(track);
  runs.push(campaign);
  const rows = campaign.rows;
  console.log(id, {
    joins: rows.length / 2,
    tiles: rows.filter((r) => r.seam).length / 2,
    probes: rows.reduce((n, r) => n + r.count, 0),
    point: Math.max(...rows.map((r) => r.maxPoint)),
    gap: Math.max(...rows.map((r) => r.maxGap)),
  });
}
const file = 'rail-surface.json.gz';
const out = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/art/rails';
const compare = process.env.REDLINE_COMPARE_DIR;
const compressed = gzipSync(JSON.stringify({ radius, levels, gaps, seed, runs }));
if (compare)
  assert(compressed.equals(readFileSync(join(compare, file))), 'Rail contact history changed');
mkdirSync(out, { recursive: true });
writeFileSync(join(out, file), compressed);
console.log(sourceRevision(), createHash('sha256').update(compressed).digest('hex'));
