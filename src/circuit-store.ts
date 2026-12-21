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
  return write(key, setup);
}
export function readLap(k: string, length: number): Lap | null {
  const data = read(k);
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
  return { time, trace, splits };
}
export function writeLap(k: string, length: number, lap: Lap) {
  const other = readLap(k, length);
  return other && other.time <= lap.time ? true : write(k, lap);
}
