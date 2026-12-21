import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import * as THREE from 'three';
import { HeadlessSimulation } from '../../src/core/simulation';
import { circuitLayout, parseTrack } from '../../src/shared/circuit/track';
import { VEHICLE_PRESET_ORDER } from '../../src/shared/presets';
import { archSegments, rolledLip, wheelOpening } from '../../src/renderer/vehicle-arches';
import { buildWheel, tyreRadius } from '../../src/renderer/alloy-wheel';
import { wheelContacts } from '../../src/renderer/wheel-contact';
import type { Disposable } from '../../src/renderer/mesh-batch';
import { makeInput } from '../headless/scenarios';

const tests = [
  ['brake', 'gp', 12, 31, 164],
  ['kerb', 'gp', 1255, 17, 212],
  ['bank', 'north', 3749, 12, 123],
  ['crest', 'south', 1724, 63, 180],
] as const;

// Project every vertex of the actual rotating mesh onto the sampled tangent.
// Since distance is affine, its minimum on a triangle is at a vertex. Pull
// the normal into mesh space once, including the left wheel's half turn.
function treadDistance(
  vertices: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
  normal: THREE.Vector3,
  centreDistance: number,
  pivot: THREE.Group,
  spinner: THREE.Group,
  left: boolean,
) {
  const dir = normal
    .clone()
    .applyQuaternion(pivot.quaternion.clone().invert())
    .multiply(pivot.scale)
    .applyQuaternion(spinner.quaternion.clone().invert());
  if (left) dir.set(-dir.x, dir.y, -dir.z);
  let min = Infinity;
  for (let i = 0; i < vertices.count; i++) {
    min = Math.min(
      min,
      vertices.getX(i) * dir.x + vertices.getY(i) * dir.y + vertices.getZ(i) * dir.z,
    );
  }
  return centreDistance + min;
}

const output = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/art/wheels';
mkdirSync(output, { recursive: true });
const records = [];
for (const [incident, id, index, speed, ticks] of tests) {
  const track = parseTrack(JSON.parse(readFileSync('public/circuits/' + id + '.json', 'utf8')), id);
  const sim = await HeadlessSimulation.create({ layout: circuitLayout(track, index), seed: 71 });
  const p = track.points[index]!;
  const resources: Disposable[] = [];
  const root = new THREE.Group(),
    contact = wheelContacts(root, resources);
  const pivot = new THREE.Group(),
    spinner = new THREE.Group();
  try {
    for (const car of VEHICLE_PRESET_ORDER) {
      let peak = 0,
        minTread = Infinity,
        maxTread = -Infinity,
        axis = 0,
        crown = -Infinity,
        clearance = Infinity,
        off = 0,
        kerb = 0,
        drop = 0,
        contactTick = 0,
        load = 0;
      const frames = [];
      let control = '';
      for (const render of [false, true]) {
        sim.reset(71, car);
        sim.recoverCircuit(index);
        const start = sim['rig']['chassisBody'];
        const pos = start.translation();
        const spec = sim.getPreset();
        const well = wheelOpening(spec);
        // A sphere around the actual tyre bounds the swept volume even at
        // full lock. The polygonal arch is smaller at its chord midpoint.
        const geo = buildWheel(car);
        const posAttr = geo.getAttribute('position');
        pivot.scale.set(1, spec.wheelRadiusM / tyreRadius, spec.wheelRadiusM / tyreRadius);
        let extent = 0;
        for (let vertex = 0; vertex < posAttr.count; vertex++) {
          extent = Math.max(
            extent,
            Math.hypot(
              posAttr.getX(vertex),
              (Math.hypot(posAttr.getY(vertex), posAttr.getZ(vertex)) * spec.wheelRadiusM) /
                tyreRadius,
            ),
          );
        }
        const available =
          (well.radius - rolledLip) * Math.cos(Math.PI / (2 * archSegments)) - extent;
        const r = incident === 'kerb' ? p.right - spec.halfTrackM - 0.085 : 0;
        start.setTranslation(
          { x: pos.x + p.rx * r, y: pos.y + p.bank * r, z: pos.z + p.rz * r },
          true,
        );
        const side = incident === 'kerb' ? 2.12 : 0;
        start.setLinvel(
          { x: p.rz * speed + p.rx * side, y: speed * p.grade, z: -p.rx * speed + p.rz * side },
          true,
        );
        const hash = createHash('sha256');
        for (let i = 0; i < ticks; i++) {
          const input = makeInput(
            0,
            incident === 'brake' && i >= 25 ? 1 : 0,
            incident === 'bank' ? 0.16 : 0,
            0,
            false,
          );
          sim.step(input);
          const v = sim.getSnapshot();
          const state = {
            tick: i + 1,
            position: v.position,
            rotation: v.rotation,
            speed: v.speedMs,
            omega: v.angularVelocity,
            tilt: v.weightTransfer,
            collisions: v.totalCollisions,
            wheels: v.wheels,
          };
          const row = JSON.stringify(state);
          hash.update(row);
          if (!render) continue;
          const frame = JSON.parse(row);
          const tilt = new THREE.Quaternion().setFromEuler(
            new THREE.Euler(
              v.weightTransfer.visualPitchRad,
              0,
              v.weightTransfer.visualRollRad,
              'YXZ',
            ),
          );
          frame.poses = [];
          for (const t of [0, 0.5, 1]) {
            root.position.copy(v.prevPosition).lerp(new THREE.Vector3().copy(v.position), t);
            root.quaternion
              .copy(v.prevRotation)
              .slerp(new THREE.Quaternion().copy(v.rotation), t)
              .normalize();
            const inv = root.quaternion.clone().invert(),
              toPanel = tilt.clone().invert();
            const wheels = [];
            for (const [k, w] of v.wheels.entries()) {
              const offset = new THREE.Vector3(
                (k % 2 ? 1 : -1) * spec.halfTrackM,
                -spec.halfHeightM + 0.08 - spec.suspension.restLengthM,
                k < 2 ? -spec.frontAxleZM : spec.rearAxleZM,
              );
              contact.place(
                pivot,
                spinner,
                offset,
                spec.suspension.restLengthM,
                spec.wheelRadiusM,
                w,
              );
              const local = pivot.position.clone().sub(root.position).applyQuaternion(inv);
              axis = Math.max(axis, Math.hypot(local.x - offset.x, local.z - offset.z));
              const body = local.clone().applyQuaternion(toPanel);
              clearance = Math.min(
                clearance,
                available - Math.hypot(Math.max(0, body.y - well.y), body.z - offset.z),
              );
              crown = Math.max(crown, body.y + spec.wheelRadiusM);
              const normal = new THREE.Vector3().copy(w.contactNormal).normalize();
              const patch = new THREE.Vector3().copy(w.worldPos);
              patch.y -= spec.wheelRadiusM;
              const error = w.grounded
                ? pivot.position.clone().sub(patch).dot(normal) - spec.wheelRadiusM
                : 0;
              const tread = w.grounded
                ? treadDistance(
                    posAttr,
                    normal,
                    spec.wheelRadiusM + error,
                    pivot,
                    spinner,
                    k % 2 === 0,
                  )
                : null;
              if (tread !== null) {
                minTread = Math.min(minTread, tread);
                maxTread = Math.max(maxTread, tread);
              }
              if (w.grounded) {
                peak = Math.max(peak, Math.abs(error));
                assert(
                  new THREE.Vector3(0, 1, 0).applyQuaternion(pivot.quaternion).distanceTo(normal) <
                    1e-6,
                );
                if (t === 1 && w.surface === 'kerb') kerb++;
                if (w.normalLoadN > load) {
                  load = w.normalLoadN;
                  contactTick = i + 1;
                }
              } else {
                if (t === 1) off++;
                drop = Math.max(drop, local.distanceTo(offset));
              }
              wheels.push({
                local: local.toArray(),
                body: body.toArray(),
                orientation: pivot.quaternion.toArray(),
                spin: spinner.rotation.x,
                error,
                tread,
              });
            }
            assert.equal(contact.finish(), v.wheels.filter((w) => w.grounded).length);
            frame.poses.push({ t, wheels });
          }
          frames.push(frame);
        }
        geo.dispose();
        const digest = hash.digest('hex');
        if (!render) control = digest;
        else assert.equal(digest, control);
      }
      const summary = {
        incident,
        car,
        index,
        ticks,
        speed,
        off,
        kerb,
        contactTick,
        peak,
        minTread,
        maxTread,
        axis,
        crown,
        clearance,
        drop,
        control,
        collisions: frames.at(-1).collisions,
      };
      console.log(
        incident,
        car,
        'off',
        off,
        'kerb',
        kerb,
        'peak mm',
        Math.round(peak * 1e4) / 10,
        'top mm',
        Math.round(crown * 1e3),
        'hits',
        summary.collisions,
      );
      assert(!summary.collisions);
      assert(peak < 0.002 && axis < 1e-6 && drop < 1e-6, JSON.stringify(summary));
      assert(minTread >= -1e-6 && maxTread < 0.002, JSON.stringify(summary));
      assert(clearance > 0, JSON.stringify(summary));
      if (incident === 'kerb') assert(kerb > 0 && kerb < ticks * 2);
      if (incident === 'bank') assert(Math.abs(p.bank) > 0.3);
      if (incident === 'crest') {
        assert(
          off > 0 && frames.some((f) => f.wheels.every((w: { grounded: boolean }) => !w.grounded)),
        );
        assert(frames.at(-1).wheels.every((w: { grounded: boolean }) => w.grounded));
      }
      if (incident === 'brake') assert(frames.at(-1).speed < speed * 0.9);
      records.push({ summary, frames });
    }
  } finally {
    sim.dispose();
    for (const r of resources) r.dispose();
  }
}
writeFileSync(output + '/wheels.json.gz', gzipSync(JSON.stringify(records)));
const evidence = records.map(({ summary, frames }) => {
  const events = [summary.contactTick];
  if (summary.incident === 'brake') events.push(26);
  if (summary.incident === 'crest')
    events.push(frames.find((f) => f.wheels.some((w: { grounded: boolean }) => !w.grounded)).tick);
  if (summary.incident === 'kerb')
    events.push(
      frames.find((f) => f.wheels.some((w: { surface: string }) => w.surface === 'kerb')).tick,
    );
  return {
    summary,
    events,
    frames: frames.filter((f) => events.some((t) => Math.abs(f.tick - t) <= 1)),
  };
});
writeFileSync(output + '/wheel-events.json.gz', gzipSync(JSON.stringify(evidence)));
console.log(
  'Minimum wheelhouse clearance, mm',
  Math.min(...records.map((r) => r.summary.clearance)) * 1000,
  'Mesh to plane, mm',
  Math.min(...records.map((r) => r.summary.minTread)) * 1000,
  Math.max(...records.map((r) => r.summary.maxTread)) * 1000,
);
