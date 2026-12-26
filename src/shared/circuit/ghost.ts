import { recordBinding } from '../storage-keys';
import { FIXED_DT, type VehicleSnapshot } from '../types';
import type { LapClock } from './timing';

const RATE = 10;
const MAX_SECONDS = 3600;
const STRIDE = 7;
const HEADER = 28;
const VERSION = 1;

export interface GhostLap {
  readonly time: number;
  // Absolute centimetres, then four signed normalized quaternion components.
  readonly samples: Int32Array;
}
export interface GhostPlayback {
  readonly lap: GhostLap | null;
  readonly elapsed: number;
}
export function frameCount(time: number) {
  return Math.ceil(time * RATE) + 1;
}
export class GhostRecorder {
  private readonly data = new Int32Array(frameCount(MAX_SECONDS) * STRIDE);
  private count = 0;
  private lap = 0;
  reset() {
    this.count = 0;
    this.lap = 0;
  }
  private add(v: Readonly<VehicleSnapshot>, t: number) {
    if (this.count >= this.data.length / STRIDE) return;
    const a = v.prevPosition,
      b = v.position,
      c = v.prevRotation,
      d = v.rotation;
    const h = 1 - t;
    const sign = c.x * d.x + c.y * d.y + c.z * d.z + c.w * d.w < 0 ? -1 : 1;
    const i = this.count++ * STRIDE;
    this.data[i] = Math.round((a.x * h + b.x * t) * 100);
    this.data[i + 1] = Math.round((a.y * h + b.y * t) * 100);
    this.data[i + 2] = Math.round((a.z * h + b.z * t) * 100);
    this.data[i + 3] = Math.round((c.x * h + d.x * t * sign) * 32767);
    this.data[i + 4] = Math.round((c.y * h + d.y * t * sign) * 32767);
    this.data[i + 5] = Math.round((c.z * h + d.z * t * sign) * 32767);
    this.data[i + 6] = Math.round((c.w * h + d.w * t * sign) * 32767);
  }
  // Sample at exact tenths of a second. Both ends use the interpolated start-line pose.
  tick(v: Readonly<VehicleSnapshot>, clock: Readonly<LapClock>): GhostLap | null {
    if (!clock.lap || (this.lap === 0 && clock.fault)) return null;
    if (this.lap === clock.lap) {
      if (!clock.fault && this.count / RATE <= clock.elapsed)
        this.add(v, 1 - (clock.elapsed - this.count / RATE) / FIXED_DT);
      return null;
    }
    let result: GhostLap | null = null;
    const f = 1 - clock.elapsed / FIXED_DT;
    if (this.lap && clock.personal && clock.last <= MAX_SECONDS) {
      const count = frameCount(clock.last);
      if (this.count === count - 2) this.add(v, f - (clock.last - this.count / RATE) / FIXED_DT);
      if (this.count === count - 1) {
        this.add(v, f);
        result = { time: clock.last, samples: this.data.slice(0, this.count * STRIDE) };
      }
    }
    this.count = 0;
    this.lap = clock.lap;
    this.add(v, f);
    return result;
  }
}

// Only the first position needs 32 bits per axis. At 10 Hz the deltas fit in 16 bits.
function checksum(bytes: Uint8Array, key: string) {
  const binding = recordBinding(key);
  let value = 2166136261;
  for (let i = 0; i < binding.length; i++)
    value = Math.imul(value ^ binding.charCodeAt(i), 16777619);
  for (let i = 4; i < bytes.length; i++) value = Math.imul(value ^ bytes[i]!, 16777619);
  return value >>> 0;
}
export function encodeGhost({ time, samples }: GhostLap, binding = '') {
  const bytes = new Uint8Array(HEADER + samples.length * 2);
  const view = new DataView(bytes.buffer);
  view.setUint32(4, VERSION, true);
  view.setFloat64(8, time, true);
  for (let j = 0; j < 3; j++) view.setInt32(16 + j * 4, samples[j]!, true);
  for (let i = 0; i < samples.length; i++) {
    const n = i % STRIDE < 3 ? (i < 3 ? 0 : samples[i]! - samples[i - STRIDE]!) : samples[i]!;
    view.setInt16(HEADER + i * 2, n, true);
  }
  view.setUint32(0, checksum(bytes, binding), true);
  return bytes;
}
export function decodeGhost(raw: unknown, time: number, binding = ''): GhostLap | null {
  if (
    !(raw instanceof Uint8Array) ||
    !Number.isFinite(time) ||
    time <= 0 ||
    time > MAX_SECONDS ||
    raw.length !== HEADER + frameCount(time) * STRIDE * 2
  )
    return null;
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  if (
    view.getUint32(4, true) !== VERSION ||
    view.getFloat64(8, true) !== time ||
    checksum(raw, binding) !== view.getUint32(0, true)
  )
    return null;
  const samples = new Int32Array(frameCount(time) * STRIDE);
  for (let i = 0; i < samples.length; i += STRIDE) {
    let norm = 0;
    for (let j = 0; j < STRIDE; j++) {
      const n = view.getInt16(HEADER + (i + j) * 2, true);
      if (j < 3) {
        if (Math.abs(n) > 1200) return null;
        const cm = (i ? samples[i + j - STRIDE]! : view.getInt32(16 + j * 4, true)) + n;
        if (Math.abs(cm) > 1010000) return null;
        samples[i + j] = cm;
      } else {
        samples[i + j] = n;
        norm += (n / 32767) ** 2;
      }
    }
    if (Math.abs(norm - 1) > 0.01) return null;
  }
  return { time, samples };
}

// Interpolate into a caller-owned pose so playback never allocates or enters physics.
export function sampleGhost(lap: GhostLap, time: number, out: Float64Array) {
  const data = lap.samples;
  const i = Math.min(Math.floor(time * RATE), data.length / STRIDE - 2);
  const k = i * STRIDE,
    j = k + STRIDE;
  const f = Math.min(1, (time - i / RATE) / Math.min(1 / RATE, lap.time - i / RATE));
  let sign = 0;
  for (let a = 3; a < 7; a++) sign += data[k + a]! * data[j + a]!;
  let norm = 0;
  for (let a = 0; a < 7; a++) {
    const n = data[k + a]! * (1 - f) + data[j + a]! * f * (a >= 3 && sign < 0 ? -1 : 1);
    out[a] = a < 3 ? n * 0.01 : n;
    if (a >= 3) norm += n * n;
  }
  const scale = 1 / Math.sqrt(norm);
  for (let a = 3; a < 7; a++) out[a] = out[a]! * scale;
}
