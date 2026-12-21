import { Ray, Triangle, Vector3 } from 'three';
import { DriveSound } from '../../src/audio/drive-sound';
import { HeadlessSimulation } from '../../src/core/simulation';
import { circuitLayout, type Track } from '../../src/shared/circuit/track';
import { circuitTiles } from '../../src/shared/circuit/ribbon';
import { SURFACES } from '../../src/shared/surfaces';
import type { SurfaceTag, Vec3 } from '../../src/shared/types';
import { makeInput } from '../headless/scenarios';
import type { SurfaceStudy } from './road-mask';

// Use the same Float32 triangles passed to Rapier and to the scene. Search
// in height as well as plan so an overlapping road cannot satisfy the test.
function inspect(track: Track) {
  const segments = new Map<number, Triangle[]>();
  for (const { floor } of circuitTiles(track)) {
    const v = new Float32Array(floor.xyz);
    for (const [k, i] of floor.segments.entries()) {
      const list: Triangle[] = [];
      const at = (j: number) => new Vector3().fromArray(v, 3 * floor.indices[k * 48 + j]!);
      for (let j = 0; j < 48; j += 3) list.push(new Triangle(at(j), at(j + 1), at(j + 2)));
      segments.set(i, list);
    }
  }
  const ray = new Ray(new Vector3(), new Vector3(0, -1, 0)),
    dest = new Vector3();
  return (hint: number, p: Vec3) => {
    let error = Infinity,
      face = -1;
    ray.origin.set(p.x, p.y + 1, p.z);
    for (let i = hint - 6; i <= hint + 6; i++) {
      for (const tri of segments.get(i) ?? []) {
        if (!ray.intersectTriangle(tri.a, tri.b, tri.c, false, dest)) continue;
        const d = Math.abs(p.y - dest.y);
        if (d < error) {
          error = d;
          face = i;
        }
      }
    }
    if (error > 0.002) throw Error('No matching height ' + [track.id, hint, error]);
    return { error, face };
  };
}

function targets(param: AudioParam) {
  const set = param.setTargetAtTime.bind(param);
  const trace = { value: 0, at: -1 };
  param.setTargetAtTime = (value, t, ramp) => {
    trace.value = value;
    trace.at = t;
    return set(value, t, ramp);
  };
  return trace;
}
export async function crossEdges(mask: SurfaceStudy) {
  const track = mask.track,
    faceAt = inspect(track);
  const cases =
    track.id === 'gp' ? [57, 1279] : track.id === 'north' ? [5715, 4975, 3748] : [1937, 2316];
  const sim = await HeadlessSimulation.create({
    seed: 71,
    layout: circuitLayout(track, cases[0]!),
  });
  const reports = [];
  try {
    for (const index of cases)
      for (const side of [-1, 1])
        for (const direction of [1, -1]) {
          sim.reset(71, 'ff_compact', 'Sport');
          sim.recoverCircuit(index);
          const p = track.points[index]!,
            v = sim.getSnapshot(),
            spec = sim.getPreset();
          const body = sim['rig']['chassisBody'],
            pos = body.translation();
          const shoulder = side < 0 ? p.left : p.right;
          const r = side * (shoulder - spec.halfTrackM + (direction > 0 ? -0.49 : 1.43));
          const lateral = side * direction * 7.3,
            forward = 10;
          body.setTranslation(
            { x: pos.x + p.rx * r, y: pos.y + p.bank * r, z: pos.z + p.rz * r },
            true,
          );
          body.setLinvel(
            {
              x: p.rz * forward + p.rx * lateral,
              y: forward * p.grade + lateral * p.bank,
              z: -p.rx * forward + p.rz * lateral,
            },
            true,
          );
          sim['rig']['world'].propagateModifiedBodyPositionsToColliders();
          sim['rig']['syncSnapshot'](1 / 120);
          const ctx = new OfflineAudioContext(2, 24000, 48000);
          const sound = new DriveSound(ctx, ctx.createGain(), ctx.destination);
          const tone = targets(sound['rumble'].frequency),
            pan = targets(sound['pan'].pan);
          const seq = v.wheels.map(() => [] as { tick: number; tag: SurfaceTag }[]);
          const switches: { tick: number; tag: SurfaceTag; hz: number; pan: number }[] = [];
          let height = 0,
            count = 0;
          for (let i = 0; i < 48; i++) {
            sim.step(makeInput());
            const now = i / 120;
            sound.update(v, now);
            let tag: SurfaceTag = 'asphalt';
            for (const [j, w] of v.wheels.entries()) {
              if (!w.grounded) continue;
              const patch = { ...w.worldPos, y: w.worldPos.y - spec.wheelRadiusM };
              const { error, face } = faceAt(index, patch);
              height = Math.max(height, error);
              count++;
              mask.point(face, patch, w.surface);
              if (SURFACES[w.surface].gripMultiplier < SURFACES[tag].gripMultiplier)
                tag = w.surface;
              if (seq[j]!.at(-1)?.tag !== w.surface) seq[j]!.push({ tick: v.tick, tag: w.surface });
            }
            const hz =
              (tag === 'grass' ? 463 : tag === 'kerb' ? 145 : tag === 'concrete' ? 78 : 96) +
              v.speedMs * (tag === 'grass' ? 10 : tag === 'concrete' ? 2.2 : 4);
            const bias = v.wheels.reduce(
              (s, w, j) =>
                w.grounded && w.surface === tag && tag !== 'asphalt' ? s + (j % 2 ? 1 : -1) : s,
              0,
            );
            if (
              tone.at !== now ||
              pan.at !== now ||
              v.dominantSurface !== tag ||
              Math.abs(pan.value - bias * 0.33) > 1e-6 ||
              Math.abs(tone.value - hz) > 0.001
            )
              throw Error('Late or misplaced road voice ' + [track.id, index, v.tick, tag]);
            if (switches.at(-1)?.tag !== tag)
              switches.push({ tick: v.tick, tag, hz, pan: pan.value });
            const done = [side === 1 ? 1 : 0, side === 1 ? 3 : 2].every(
              (j) =>
                seq[j]!.length > 1 &&
                seq[j]!.at(-1)?.tag ===
                  (direction === 1 ? 'grass' : p.concrete ? 'concrete' : 'asphalt'),
            );
            if (done) break;
          }
          const audio = await ctx.startRendering();
          const rms = Math.sqrt(
            audio.getChannelData(0).reduce((s, x) => s + x * x, 0) / audio.length,
          );
          if (!(rms > 0) || v.totalCollisions)
            throw Error('Silent crossing or wall contact ' + [index, side, direction]);
          const order = [p.concrete ? 'concrete' : 'asphalt', ...(p.kerb ? ['kerb'] : []), 'grass'];
          if (direction < 0) order.reverse();
          for (const j of side === 1 ? [1, 3] : [0, 2])
            if (seq[j]!.map((s) => s.tag).join() !== order.join())
              throw Error(
                'Crossing ' + [track.id, index, side, direction, j] + ' ' + JSON.stringify(seq),
              );
          reports.push({ index, side, direction, height, count, seq, switches, rms });
        }
  } finally {
    sim.dispose();
  }
  return reports;
}
