import { railError } from './rail-distance';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HeadlessSimulation } from '../../src/core/simulation';
import { VEHICLE_PRESET_ORDER } from '../../src/shared/presets';
import { parseTrack, circuitLayout } from '../../src/shared/circuit/track';
import { edge } from '../../src/shared/circuit/ribbon';
import { makeInput } from '../headless/scenarios';

// The collider changes body at the first station in the new 200 m tile.
// Approach at six degrees, engage before that joint and coast through it.
const seams = { gp: 65, north: 5694, south: 2184 };

const coast = makeInput(),
  seed = 71;
function* conditions(stress: boolean, sample: boolean) {
  const angles = stress ? [3, 6, 10] : [6];
  const distances = stress ? [3.2, 5.73, 6.55, 6.86, 7.07, 7.55] : [3.2];
  const cars = sample ? (['ff_compact'] as const) : VEHICLE_PRESET_ORDER;
  for (const car of cars)
    for (const speed of [15, 34])
      for (const side of [-1, 1])
        for (const direction of [-1, 1])
          for (const degrees of angles)
            for (const run of distances) yield { car, speed, side, direction, degrees, run };
}
export async function skimCases(stress: boolean, sample = false) {
  const rows = [];
  for (const [id, index] of Object.entries(seams)) {
    if (sample && id !== 'gp') continue;
    const track = parseTrack(
      JSON.parse(readFileSync('public/circuits/' + id + '.json', 'utf8')),
      id,
    );
    const p = track.points[index]!,
      prev = track.points[index - 1]!;
    assert((['x', 'z'] as const).some((a) => Math.floor(prev[a] / 200) !== Math.floor(p[a] / 200)));
    const sim = await HeadlessSimulation.create({ seed, layout: circuitLayout(track, index) });
    const rig = sim['rig'];
    let impulse = 0,
      alongNormal = 0,
      peakImpulse = 0;
    // The scoring cooldown and 220 Ns threshold can hide a gentle touch.
    // Observe the actual queue before passing it straight to the game.
    const events = rig['eventQueue'];
    const drain = events.drainContactForceEvents.bind(events);
    events.drainContactForceEvents = (dispatch) =>
      drain((ev) => {
        const wall =
          ev.collider1() === rig['chassisCollider'].handle ? ev.collider2() : ev.collider1();
        if (rig['colliderMeta'].get(wall)?.kind === 'wall') {
          const n = ev.maxForceDirection();
          alongNormal = Math.max(alongNormal, Math.abs(p.rz * n.x - p.rx * n.z));
          impulse += ev.totalForceMagnitude() / 120;
          peakImpulse = Math.max(peakImpulse, impulse);
        }
        dispatch(ev);
      });
    try {
      for (const { car, speed, side, direction, degrees, run } of conditions(stress, sample)) {
        sim.reset(seed, car, 'Sport');
        const spec = sim.getPreset();
        const angle = (degrees * Math.PI) / 180,
          along = direction * Math.cos(angle),
          out = side * Math.sin(angle);
        const span = spec.halfLengthM * Math.abs(out) + spec.halfWidthM * Math.abs(along);
        const lateral = edge(p, side * 4) - side * (span + run * Math.tan(angle));
        const start = -9 * direction;
        const x = p.x + p.rx * lateral + p.rz * start,
          z = p.z + p.rz * lateral - p.rx * start;
        const dx = p.rx * out + p.rz * along,
          dz = p.rz * out - p.rx * along;
        sim.teleportToPose(x, z, Math.atan2(-dx, -dz));
        const body = rig['chassisBody'];
        const y = body.translation().y + p.y + p.bank * lateral + p.grade * start;
        body.setTranslation({ x, y, z }, true);
        body.setLinvel({ x: speed * dx, y: speed * p.grade * along, z: speed * dz }, true);
        rig['world'].propagateModifiedBodyPositionsToColliders();
        rig['terrain']!.center.index = index;
        rig['terrain']!.update(x, z);
        rig['syncSnapshot'](1 / 120);
        const rails = Array.from(rig['colliderMeta'])
          .filter(([, m]) => m.kind === 'wall')
          .map(([h]) => rig['world'].getCollider(h))
          .filter((c) => c.parent()?.isEnabled());
        const near = () => {
          let best = null;
          for (const rail of rails) {
            const q = rig['chassisCollider'].contactCollider(rail, 0.15);
            if (q && (!best || q.distance < best.distance)) best = q;
          }
          return best;
        };
        const v = sim.getSnapshot();
        const frame = () => ({
          tick: v.tick,
          speed: v.speedMs,
          omega: { ...v.angularVelocity },
          position: { ...v.position },
          impulse,
          scored: v.lastImpulseNs,
          pitch: v.weightTransfer.pitchRad,
          roll: v.weightTransfer.rollRad,
          t: direction * ((v.position.x - p.x) * p.rz - (v.position.z - p.z) * p.rx),
          distance:
            side * (edge(p, side * 4) - (v.position.x - p.x) * p.rx - (v.position.z - p.z) * p.rz),
          grip: v.wheels.map((w) => [
            w.grounded,
            w.surface,
            w.normalLoadN,
            w.slipAngleRad,
            w.slipRatio,
          ]),
        });
        let firstPatch = null;
        let closest = Infinity,
          minSpeed = Infinity,
          hit = null,
          cross = null;
        impulse = alongNormal = peakImpulse = 0;
        const initial = frame();
        for (let i = 0; i < Math.ceil((120 * 23) / speed); i++) {
          impulse = 0;
          const q = hit ? null : near();
          sim.step(coast);
          const f = frame();
          if (!hit && impulse > 0) {
            if (!q) throw Error('Contact while clear of rail');
            firstPatch = {
              point: { ...q.point2 },
              gap: q.distance,
              error: railError(track, index, side, q.point2),
            };
            hit = f;
          }
          if (!cross && f.t >= 0) cross = f;
          closest = Math.min(closest, f.distance);
          minSpeed = Math.min(minSpeed, f.speed);
          if (f.t > 9) break;
        }
        const last = frame();
        rows.push({
          id,
          index,
          car,
          speed,
          side,
          direction,
          degrees,
          run,
          initial,
          hit,
          cross,
          last,
          firstPatch,
          closest,
          minSpeed,
          peakImpulse,
          alongNormal,
          halfWidth: spec.halfWidthM,
        });
      }
    } finally {
      sim.dispose();
    }
  }
  return rows;
}

type Skim = Awaited<ReturnType<typeof skimCases>>[number];
export function clearedJoint(r: Skim) {
  return (
    !!r.hit &&
    !!r.firstPatch &&
    r.firstPatch.error <= 0.002 &&
    r.hit.t < 0 &&
    !!r.cross &&
    r.last.t >= 9 &&
    r.minSpeed >= r.speed * 0.7 &&
    r.closest >= r.halfWidth - 0.002 &&
    r.alongNormal <= 0.002
  );
}
