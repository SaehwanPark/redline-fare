import { trackBodyY } from '../../src/renderer/vehicle-arches';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Group, Quaternion, Vector3 } from 'three';
import { wheelEnvelope } from '../art/wheel-fit';
import { wheelContacts } from '../../src/renderer/wheel-contact';
import type { Disposable } from '../../src/renderer/mesh-batch';
import { legendPreset, legends } from '../../src/shared/circuit/legends';
import type { VehicleSnapshot } from '../../src/shared/types';
import { devices } from '../circuit/devices';
import { drive, readTrack } from './run';

const model = legends.find((k) => k === process.argv[2]);
assert(model);
const dir = process.argv[3] ?? 'artifacts/legends';
const spec = legendPreset(model);
const rows = [];
const endurance = process.argv.includes('--endurance');
for (const id of ['gp', 'north', 'south']) {
  const track = readTrack(id);
  const files: string[] = [...devices];
  if (!endurance && id === 'north') files.push('14729', '58313', '91009');
  for (const suffix of files) {
    const key = dir + '/' + model + '-' + id + '-' + suffix;
    const expected = JSON.parse(readFileSync(key + '.json', 'utf8'));
    assert.equal(expected.valid, endurance ? 5 : 1);
    const tape = new Float64Array(
      Uint8Array.from(gunzipSync(readFileSync(key + '.f64.gz'))).buffer,
    );
    const resources: Disposable[] = [];
    const root = new Group(),
      pivot = new Group(),
      spin = new Group();
    const contact = wheelContacts(root, resources);
    const { geo, well, available } = wheelEnvelope(spec);
    resources.push(geo);
    const offset = new Vector3(),
      tmp = new Vector3(),
      delta = new Vector3(),
      normal = new Vector3(),
      q = new Quaternion(),
      local = new Quaternion();
    const radius = spec.wheelRadiusM,
      rest = spec.suspension.restLengthM;
    let samples = 0,
      free = 0,
      air = 0,
      minSpace = 1,
      maxPlane = 0,
      maxPatch = 0,
      nearest = 0,
      worst = 0,
      maxCompression = 0;
    const landings: {
      start: number;
      end: number;
      s: number;
      up: number;
      speed: number;
      normalN: number[];
      rotation: number[];
    }[] = [];
    function check(v: Readonly<VehicleSnapshot>, s: number) {
      if (v.groundedWheels === 0) air++;
      else if (air) {
        landings.push({
          start: v.tick - air,
          end: v.tick,
          s,
          up: v.uprightDot,
          speed: v.speedKmh,
          normalN: v.wheels.map((w) => w.normalLoadN),
          rotation: [v.rotation.x, v.rotation.y, v.rotation.z, v.rotation.w],
        });
        air = 0;
      }
      for (const alpha of [0, 0.5, 1]) {
        root.position.copy(v.prevPosition).lerp(tmp.copy(v.position), alpha);
        root.quaternion.copy(v.prevRotation).slerp(q.copy(v.rotation), alpha);
        local.copy(root.quaternion).invert();
        let count = 0;
        const xy = contact.mesh.geometry.getAttribute('position');
        for (const w of v.wheels) {
          samples++;
          const front = w.index < 2;
          offset.set(
            w.index % 2 ? spec.halfTrackM : -spec.halfTrackM,
            -spec.halfHeightM +
              0.28 +
              (front ? spec.track!.frontDropM : spec.track!.rearDropM) -
              rest,
            front ? -spec.frontAxleZM : spec.rearAxleZM,
          );
          contact.place(pivot, spin, offset, rest, radius, w);
          delta.copy(pivot.position).sub(root.position).applyQuaternion(local);
          const gap =
            available -
            Math.hypot(Math.max(0, delta.y - (well.y + trackBodyY)), delta.z - offset.z);
          if (gap < minSpace) {
            nearest = v.tick;
            minSpace = gap;
          }
          if (!w.grounded) {
            if (alpha === 1) free++;
            continue;
          }
          maxCompression = Math.max(maxCompression, w.compression);
          normal.copy(w.contactNormal).normalize();
          tmp.copy(w.worldPos);
          tmp.y -= radius;
          const plane = Math.abs(delta.copy(pivot.position).sub(tmp).dot(normal) - radius);
          if (plane > maxPlane) {
            worst = v.tick;
            maxPlane = plane;
          }
          delta.set(0, 0, 0);
          for (let i = 0; i < 4; i++)
            delta.addScaledVector(tmp.fromBufferAttribute(xy, 4 * count + i), 0.25);
          maxPatch = Math.max(
            maxPatch,
            delta.distanceTo(tmp.copy(pivot.position).addScaledVector(normal, 0.009 - radius)),
          );
          count++;
        }
        assert.equal(count, contact.finish());
      }
    }
    try {
      const { report } = await drive(
        {
          spec,
          track,
          seed: expected.seed,
          device: expected.device,
          laps: expected.valid,
          pace: expected.pace,
          inspect: check,
        },
        tape,
      );
      assert.deepEqual(report, expected);
      assert.equal(air, 0);
      const row = {
        id,
        suffix,
        samples,
        free,
        minSpace,
        nearest,
        maxPlane,
        worst,
        maxPatch,
        maxCompression,
        landings,
      };
      rows.push(row);
      console.log(
        id,
        suffix,
        samples,
        minSpace,
        maxPlane,
        maxPatch,
        maxCompression,
        landings.length,
      );
    } finally {
      for (const d of resources) d.dispose();
    }
  }
}
writeFileSync(dir + '/' + model + '-contacts.json', JSON.stringify(rows, null, 2) + '\n');
assert(rows.every((r) => r.minSpace > 0 && r.maxPlane < 0.002 && r.maxPatch < 0.001));
