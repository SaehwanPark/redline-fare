import { parseSetup, type Setup } from './shared/circuit/setup';
import type { Lap } from './shared/circuit/timing';
const key = 'redline-fare:circuit:v1';
function read(k: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(k) ?? 'null');
  } catch {
    return null;
  }
}
function write(k: string, value: unknown) {
  try {
    localStorage.setItem(k, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
export function readSetup() {
  return parseSetup(read(key));
}
export function writeSetup(setup: Setup) {
  return write(key, { ...setup, ghost: setup.roadGhost !== 'off' });
}
// A moved or partially damaged record must not award a medal. Keep the
// original road-car JSON byte layout and scope the check to new keys only.
export function boundRecord(key: string) {
  return (
    key.includes(':sports:') ||
    key.includes(':legends:') ||
    key.startsWith('redline-fare:mountain:')
  );
}
function stamp(k: string, lap: Lap) {
  const text = JSON.stringify([k, lap.time, lap.splits, lap.trace]);
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619);
  return value >>> 0;
}
export function storedLap(k: string, lap: Lap) {
  return boundRecord(k) ? { ...lap, stamp: stamp(k, lap) } : lap;
}
export function readLap(k: string, length: number): Lap | null {
  return parseLap(k, length, read(k));
}
export function parseLap(k: string, length: number, data: unknown): Lap | null {
  if (
    !data ||
    typeof data !== 'object' ||
    !('time' in data) ||
    !('splits' in data) ||
    !('trace' in data)
  )
    return null;
  const { time, trace, splits } = data;
  if (
    typeof time !== 'number' ||
    !Number.isFinite(time) ||
    time < length / 100 ||
    !Array.isArray(trace) ||
    !Array.isArray(splits) ||
    splits.length !== 3 ||
    !splits.every((v) => Number.isFinite(v) && v > 0) ||
    Math.abs(splits[0] + splits[1] + splits[2] - time) > 0.001 ||
    trace.length !== Math.ceil(length / 10) + 1 ||
    trace[0] !== 0 ||
    trace.at(-1) !== time ||
    !trace.every((n, i) => Number.isFinite(n) && (!i || n > trace[i - 1]))
  )
    return null;
  const lap = { time, trace, splits };
  if (boundRecord(k) && (!('stamp' in data) || data.stamp !== stamp(k, lap))) return null;
  return lap;
}
export function writeLap(k: string, length: number, lap: Lap) {
  const other = readLap(k, length);
  return other && other.time <= lap.time ? true : write(k, storedLap(k, lap));
}
