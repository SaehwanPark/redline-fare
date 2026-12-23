import type { CircuitReplay } from '../../src/circuit-replay';
import type {} from '../art/zip-driver';

interface Captured {
  ticks: number;
  poses: string;
  times: number[];
  sectors: number[][];
  valid: number;
  ghostTicks: number;
  visibleTicks: number;
  peak: number;
  errors: number;
}
declare global {
  interface Window {
    finishLapObservation: () => Promise<Captured>;
  }
}

// Attach only after entering the actual ZIP and before the first pedal
// input. Keep the native recorder in place and copy its read-only arguments.
export function observeLaps(ticks: number) {
  const { sim, renderer } = window.zipSession!;
  if (sim.getSnapshot().tick !== 0) throw Error('Moving before first control');
  const playback = renderer['playback'] as CircuitReplay;
  const tick = playback.tick;
  const poses = new Float64Array(ticks * 7);
  const times: number[] = [];
  const sectors: number[][] = [];
  let count = 0,
    errors = 0,
    active = 0,
    visible = 0,
    valid = 0,
    peak = 0;
  playback.tick = function (v, c) {
    tick.call(this, v, c);
    if (count >= ticks) return;
    if (
      v.tick !== count + 1 ||
      c.fault ||
      c.lastFault ||
      v.totalCollisions ||
      sim.getPoseRevision() ||
      sim.limitCounts.speed ||
      sim.limitCounts.vertical ||
      v.track?.angularLimits
    )
      errors++;
    const p = v.position,
      q = v.rotation;
    const i = count++ * 7;
    poses[i] = p.x;
    poses[i + 1] = p.y;
    poses[i + 2] = p.z;
    poses[i + 3] = q.x;
    poses[i + 4] = q.y;
    poses[i + 5] = q.z;
    poses[i + 6] = q.w;
    if (playback.lap) active++;
    if (renderer['ghostCar']?.mesh.visible) visible++;
    peak = Math.max(peak, v.speedKmh);
    valid = c.valid;
    if (c.lastTick === v.tick && c.last > 0) {
      times.push(c.last);
      sectors.push([...c.lastSplits]);
    }
  };
  window.finishLapObservation = async () => {
    const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', poses));
    return {
      ticks: count,
      poses: Array.from(bytes, (x) => x.toString(16).padStart(2, '0')).join(''),
      times,
      sectors,
      valid,
      ghostTicks: active,
      visibleTicks: visible,
      peak,
      errors,
    };
  };
}
