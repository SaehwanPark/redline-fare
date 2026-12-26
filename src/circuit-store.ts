import { battleChoice, raceChoice, type Contest } from './shared/circuit/contest';
import { formats, gridSizes } from './shared/circuit/grid';
import { isDrivingMode } from './shared/presets';
import { isUpgradeLoadout } from './shared/upgrades';
import { isCar } from './shared/fleet';
import { parseSetup, selectedCar, type Setup } from './shared/circuit/setup';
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
// Keep the last car and its field out of the solo setup and official results.
// A stored entry cannot select a rival, change rules or raise the lap cap.
function entryKey(kind: Contest['kind']) {
  return 'redline-fare:circuit:' + kind + ':v1';
}
export function writeEntry(setup: Setup, contest: Contest) {
  const field =
    contest.kind === 'race'
      ? { count: contest.count, format: contest.format, opponents: contest.opponents }
      : contest.opponent;
  return write(entryKey(contest.kind), { car: selectedCar(setup), setup, field });
}
export function readEntry(kind: Contest['kind']) {
  const value = read(entryKey(kind));
  if (
    !value ||
    typeof value !== 'object' ||
    !('car' in value) ||
    !('setup' in value) ||
    !('field' in value)
  )
    return null;
  const setup = parseSetup(value.setup);
  if (selectedCar(setup) !== value.car) return null;
  const f = value.field;
  let contest: Contest = kind === 'race' ? raceChoice(setup.id) : battleChoice;
  if (f && typeof f === 'object') {
    if (contest.kind === 'race' && 'count' in f && 'format' in f && 'opponents' in f) {
      const count = gridSizes.find((n) => n === f.count);
      const format = formats.find((t) => t === f.format);
      if (
        count &&
        format &&
        Array.isArray(f.opponents) &&
        f.opponents.length === 7 &&
        f.opponents.every(isCar)
      )
        contest = { ...contest, count, format, opponents: f.opponents };
    } else if (contest.kind === 'battle' && 'kind' in f) {
      if (
        f.kind === 'random' &&
        'seed' in f &&
        typeof f.seed === 'number' &&
        Number.isInteger(f.seed) &&
        f.seed >= 0 &&
        f.seed <= 0xffffffff
      )
        contest = { ...contest, opponent: { kind: 'random', seed: f.seed } };
      if (f.kind === 'class') contest = { ...contest, opponent: { kind: 'class' } };
      if (
        f.kind === 'open' &&
        'model' in f &&
        isCar(f.model) &&
        'mode' in f &&
        isDrivingMode(f.mode) &&
        'parts' in f &&
        isUpgradeLoadout(f.parts)
      )
        contest = {
          ...contest,
          opponent: { kind: 'open', model: f.model, mode: f.mode, parts: f.parts },
        };
    }
  }
  return { setup, contest };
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
