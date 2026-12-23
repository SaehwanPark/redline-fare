import { Ray, Vector3 } from 'three';
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { circuitTiles } from '../../src/shared/circuit/ribbon';
import { legendPreset } from '../../src/shared/circuit/legends';
import { drive, readTrack } from './run';

// Trace the same float32 floor as Rapier with an independent triangle test.
// Work from the pose before integration, when the suspension rays were cast.
const root = process.argv[2] ?? 'artifacts/legends';
const track = readTrack('north'),
  spec = legendPreset('evo');
const reach = spec.suspension.restLengthM + spec.wheelRadiusM;
const sites = [
  { name: 'Flugplatz', low: 2180, high: 2560 },
  { name: 'Fuchsröhre', low: 4200, high: 4880 },
  { name: 'Karussell', low: 11800, high: 12250 },
  { name: 'Pflanzgarten', low: 14900, high: 15900 },
];
const faces: Vector3[][] = Array.from(track.points, () => []);
for (const { floor } of circuitTiles(track)) {
  const vertices = Float32Array.from(floor.xyz);
  for (const [i, segment] of floor.segments.entries()) {
    if (
      !sites.some(
        ({ low, high }) =>
          track.points[segment]!.s > low - 50 && track.points[segment]!.s < high + 50,
      )
    )
      continue;
    for (let j = 0; j < 48; j++)
      faces[segment]!.push(new Vector3().fromArray(vertices, 3 * floor.indices[48 * i + j]!));
  }
}
const ray = new Ray(),
  point = new Vector3();
function distance(index: number, x: number, y: number, z: number) {
  let best = Infinity;
  ray.origin.set(x, y, z);
  for (let i = index - 3; i <= index + 3; i++) {
    const f = faces[i]!;
    for (let k = 0; k < f.length; k += 3)
      if (ray.intersectTriangle(f[k]!, f[k + 1]!, f[k + 2]!, false, point))
        best = Math.min(best, point.distanceTo(ray.origin));
  }
  assert(Number.isFinite(best));
  return best;
}
const results = [];
for (const seed of [14729, 58313, 91009]) {
  const key = root + '/evo-north-' + seed;
  const r: Awaited<ReturnType<typeof drive>>['report'] = JSON.parse(
    readFileSync(key + '.json', 'utf8'),
  );
  const input = new Float64Array(Uint8Array.from(gunzipSync(readFileSync(key + '.f64.gz'))).buffer);
  const groups = sites.map(({ name, low, high }) => ({
    name,
    low,
    high,
    count: 0,
    maxSpeed: 0,
    minUp: 1,
    minBody: Infinity,
    maxCompression: 0,
    maxAbsVertical: 0,
    minLoad: [Infinity, Infinity, Infinity, Infinity],
    maxLoad: [0, 0, 0, 0],
    free: [0, 0, 0, 0],
    unloaded: [0, 0, 0, 0],
    maxFreeGap: 0,
    maxRayError: 0,
    events: [] as {
      tick: number;
      s: number;
      wheel: number;
      grounded: boolean;
      up: number;
      rotation: number[];
      normal: number[];
      speed: number;
      vertical: number;
    }[],
    samples: [] as number[][],
  }));
  let prior = -1,
    index = 0,
    last = -100;
  const anchor = new Vector3();
  const { report } = await drive(
    {
      spec,
      track,
      device: r.device,
      pace: r.pace,
      seed,
      laps: 1,
      inspect(v, s) {
        const group = groups.find((a) => s >= a.low && s <= a.high);
        const mask = v.wheels.reduce((n, w) => n | (+w.grounded << w.index), 0);
        const change = prior < 0 ? 0 : prior ^ mask;
        prior = mask;
        if (!group) return;
        while (track.points[index + 1]!.s <= s) index++;
        const normal = v.wheels.map((w) => w.normalLoadN);
        ray.direction.set(0, -1, 0).applyQuaternion(v.prevRotation).normalize();
        const height = (x: number, y: number, z: number) => {
          anchor.set(x, y, z).applyQuaternion(v.prevRotation).add(v.prevPosition);
          return distance(index, anchor.x, anchor.y, anchor.z);
        };
        group.count++;
        group.maxSpeed = Math.max(group.maxSpeed, v.speedKmh);
        group.minUp = Math.min(group.minUp, v.uprightDot);
        group.maxAbsVertical = Math.max(group.maxAbsVertical, Math.abs(v.linearVelocity.y));
        // Trace downward from the chassis centre plane to obtain floor
        // clearance at its centre, four corners, and the four edge midpoints.
        for (const x of [-spec.halfWidthM, 0, spec.halfWidthM])
          for (const z of [-spec.halfLengthM, 0, spec.halfLengthM])
            group.minBody = Math.min(group.minBody, height(x, 0, z) - spec.halfHeightM);
        for (const w of v.wheels) {
          const i = w.index;
          const range = height(
            (i % 2 ? 1 : -1) * spec.halfTrackM,
            0.28 - spec.halfHeightM,
            i < 2 ? -spec.frontAxleZM : spec.rearAxleZM,
          );
          group.minLoad[i] = Math.min(group.minLoad[i]!, w.normalLoadN);
          group.maxLoad[i] = Math.max(group.maxLoad[i]!, w.normalLoadN);
          group.maxCompression = Math.max(group.maxCompression, w.compression);
          if (w.grounded) {
            if (!w.normalLoadN) group.unloaded[i] = group.unloaded[i]! + 1;
            group.maxRayError = Math.max(
              group.maxRayError,
              Math.abs(range - w.suspensionLength - spec.wheelRadiusM),
            );
          } else {
            assert(w.normalLoadN === 0);
            group.free[i] = group.free[i]! + 1;
            group.maxRayError = Math.max(group.maxRayError, reach - range);
            group.maxFreeGap = Math.max(group.maxFreeGap, range - reach);
          }
          if (change & (1 << i))
            group.events.push({
              tick: v.tick,
              s,
              wheel: i,
              grounded: w.grounded,
              normal,
              speed: v.speedKmh,
              up: v.uprightDot,
              vertical: v.linearVelocity.y,
              rotation: [v.rotation.x, v.rotation.y, v.rotation.z, v.rotation.w],
            });
        }
        if (s - last >= 10) {
          group.samples.push([v.tick, s, v.speedKmh, mask, ...normal, v.uprightDot]);
          last = s;
        }
      },
    },
    input,
  );
  assert.deepEqual(report, r);
  for (const g of groups) {
    console.log(
      seed,
      g.name,
      g.count,
      g.maxSpeed.toFixed(1),
      g.events.length,
      g.free,
      g.minBody.toFixed(4),
      g.maxRayError.toFixed(6),
      g.minUp.toFixed(3),
    );
    assert(
      g.count > 300 &&
        g.minBody > 0 &&
        g.minUp > 0.94 &&
        g.maxCompression < 1 &&
        g.maxRayError < 0.001,
    );
  }
  results.push({ seed, input: r.input, poses: r.poses, groups });
}
writeFileSync(root + '/evo-crests.json', JSON.stringify(results, null, 2) + '\n');
