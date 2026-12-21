import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import * as THREE from 'three';
import { HeadlessSimulation } from '../../src/core/simulation';
import { circuitLayout, parseTrack } from '../../src/shared/circuit/track';
import { LapClock } from '../../src/shared/circuit/timing';
import {
  VEHICLE_PRESETS,
  VEHICLE_PRESET_ORDER,
  DRIVING_MODE_ORDER,
} from '../../src/shared/presets';
import { DEFAULT_UPGRADE_LOADOUT, applyUpgradeLoadout } from '../../src/shared/upgrades';
import type { Disposable } from '../../src/renderer/mesh-batch';
import { wheelContacts } from '../../src/renderer/wheel-contact';
import { Driver } from '../circuit/driver';
import { sourceRevision } from '../headless/revision';
import { wheelEnvelope } from './wheel-fit';

const output = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/art/wheels';
mkdirSync(output, { recursive: true });
const revision = sourceRevision();
const seed = 71;
const runs = [];
const stress = process.argv.includes('--stress');
const modes = stress ? DRIVING_MODE_ORDER : (['Sport'] as const);
for (const id of ['gp', 'north', 'south'] as const) {
  const track = parseTrack(JSON.parse(readFileSync('public/circuits/' + id + '.json', 'utf8')), id);
  const start = track.points.length - 36;
  for (const mode of modes)
    for (const tuned of stress ? [false, true] : [false])
      for (const car of VEHICLE_PRESET_ORDER) {
        const spec = applyUpgradeLoadout(
          VEHICLE_PRESETS[car],
          tuned ? { brakes: 2, tires: 2, suspension: 2, turbo: 2 } : DEFAULT_UPGRADE_LOADOUT,
        ).preset;
        const sim = await HeadlessSimulation.create({
          layout: circuitLayout(track, start),
          presetId: car,
          drivingMode: mode,
          seed,
        });
        const resources: Disposable[] = [];
        const root = new THREE.Group(),
          pivot = new THREE.Group(),
          spin = new THREE.Group();
        const contact = wheelContacts(root, resources);
        const { well, geo, available } = wheelEnvelope(spec);
        resources.push(geo);
        try {
          sim.loadPreset(spec, true);
          const v = sim.getSnapshot(),
            c = new LapClock(track, start);
          const driver = new Driver(track, spec, seed);
          driver.input.isDigitalSteer = false;
          const offset = new THREE.Vector3(),
            point = new THREE.Vector3(),
            normal = new THREE.Vector3();
          const toBody = new THREE.Quaternion(),
            delta = new THREE.Vector3(),
            tilt = new THREE.Euler(0, 0, 0, 'YXZ');
          const q = new THREE.Quaternion();
          let peak = 0,
            clearance = Infinity,
            off = 0,
            samples = 0,
            first = 0;
          let worst = null,
            nearest = null;
          while (!c.valid) {
            sim.step(driver.drive(v, c.loc));
            c.tick(v);
            if (c.fault || v.totalCollisions || v.tick > 120 * (track.length / 7 + 10))
              throw Error('Invalid lap ' + [id, car, v.tick, c.fault]);
            tilt.set(v.weightTransfer.visualPitchRad, 0, v.weightTransfer.visualRollRad);
            for (let step = 0; step <= 2; step++) {
              const t = step * 0.5;
              root.position.copy(v.prevPosition).lerp(point.copy(v.position), t);
              root.quaternion.copy(v.prevRotation).slerp(q.copy(v.rotation), t);
              toBody.setFromEuler(tilt).premultiply(root.quaternion).invert();
              let patches = 0;
              for (let w = 0; w < 4; w++) {
                const wheel = v.wheels[w]!;
                offset.set(
                  w % 2 ? spec.halfTrackM : -spec.halfTrackM,
                  -spec.halfHeightM + 0.08 - spec.suspension.restLengthM,
                  w < 2 ? -spec.frontAxleZM : spec.rearAxleZM,
                );
                contact.place(
                  pivot,
                  spin,
                  offset,
                  spec.suspension.restLengthM,
                  spec.wheelRadiusM,
                  wheel,
                );
                samples++;
                delta.copy(pivot.position).sub(root.position).applyQuaternion(toBody);
                const space =
                  available - Math.hypot(Math.max(0, delta.y - well.y), delta.z - offset.z);
                if (space < clearance) {
                  clearance = space;
                  nearest = { tick: v.tick, s: c.loc.s, t, w };
                }
                if (!wheel.grounded) {
                  if (step === 2) off++;
                  continue;
                }
                patches++;
                point.copy(wheel.worldPos);
                point.y -= spec.wheelRadiusM;
                normal.copy(wheel.contactNormal).normalize();
                const error = delta.copy(pivot.position).sub(point).dot(normal) - spec.wheelRadiusM;
                if (Math.abs(error) > peak) {
                  peak = Math.abs(error);
                  worst = { tick: v.tick, s: c.loc.s, t, w, error, surface: wheel.surface };
                }
                if (Math.abs(error) > 0.002 && !first) first = v.tick;
              }
              assert.equal(contact.finish(), patches);
            }
          }
          const row = {
            id,
            car,
            mode,
            tuned,
            ticks: v.tick,
            best: c.best ? { time: c.best.time, splits: c.best.splits } : null,
            off,
            samples,
            clearance,
            nearest,
            peak,
            worst,
            first,
          };
          runs.push(row);
          console.log(
            id,
            car,
            mode,
            +tuned,
            v.tick,
            'min space mm',
            +(clearance * 1000).toFixed(3),
            'max plane error mm',
            +(peak * 1000).toFixed(3),
            'off',
            off,
            first,
          );
        } finally {
          sim.dispose();
          for (const r of resources) r.dispose();
        }
      }
}
writeFileSync(
  join(output, stress ? 'wheel-stress.json.gz' : 'wheel-laps.json.gz'),
  gzipSync(JSON.stringify({ revision, seed, runs })),
);
assert.equal(runs.length, stress ? 144 : 24);
assert(runs.every((r) => r.peak < 0.002 && r.clearance > 0 && r.best));
