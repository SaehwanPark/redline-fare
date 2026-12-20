import { clamp } from '../shared/math';
import type { NpcArchetype } from '../shared/phase2-types';

export const CONFLICT_RANGE_SQ = 120 ** 2;

/** Intersect time intervals on both NPC axes. Infinity means the two
 * footprints never occupy the crossing at the same time. */
export function timeToContact(
  long: number,
  side: number,
  vLong: number,
  vSide: number,
  depth: number,
  width: number,
) {
  if (Math.abs(vLong) < 1e-5 && Math.abs(long) > depth) return Infinity;
  if (Math.abs(vSide) < 1e-5 && Math.abs(side) > width) return Infinity;
  const enterLong = Math.abs(vLong) < 1e-5 ? -Infinity : (-Math.sign(vLong) * depth - long) / vLong;
  const exitLong = Math.abs(vLong) < 1e-5 ? Infinity : (Math.sign(vLong) * depth - long) / vLong;
  const enterSide = Math.abs(vSide) < 1e-5 ? -Infinity : (-Math.sign(vSide) * width - side) / vSide;
  const exitSide = Math.abs(vSide) < 1e-5 ? Infinity : (Math.sign(vSide) * width - side) / vSide;
  const start = Math.max(0, enterLong, enterSide);
  return start <= Math.min(exitLong, exitSide) ? start : Infinity;
}

interface Driver {
  archetype: NpcArchetype;
  speedMs: number;
  widthM: number;
  lengthM: number;
  dodgeM: number;
  holdSec: number;
  accelerationLimit: number;
  contactSec: number;
}

/** A fast safety check independent of the slower route/indicator decisions.
 * A dodge stays inside the current lane even at maximum displacement. */
export function anticipatePlayer(
  npc: Driver,
  dt: number,
  fx: number,
  fz: number,
  laneWidth: number,
  dx: number,
  dz: number,
  px: number,
  pz: number,
  vx: number,
  vz: number,
  halfLength: number,
  halfWidth: number,
  allowDodge: boolean,
) {
  npc.accelerationLimit = Infinity;
  npc.contactSec = Infinity;
  npc.holdSec = Math.max(0, npc.holdSec - dt);
  let target = npc.holdSec > 0 ? npc.dodgeM : 0;
  if (dx * dx + dz * dz < CONFLICT_RANGE_SQ) {
    const long = dx * fx + dz * fz,
      side = -dx * fz + dz * fx;
    const forward = vx * fx + vz * fz,
      across = -vx * fz + vz * fx;
    const cosine = Math.abs(px * fx + pz * fz),
      sine = Math.abs(-px * fz + pz * fx);
    const depth = npc.lengthM * 0.5 + cosine * halfLength + sine * halfWidth;
    const width = npc.widthM * 0.5 + sine * halfLength + cosine * halfWidth;
    const closing = npc.speedMs - forward;
    npc.contactSec = timeToContact(long, side, -closing, across, depth, width);
    // Leave room for a driver to finish crossing before resuming acceleration.
    const crossing = Math.abs(across) > 1.5;
    const ttc = timeToContact(
      long,
      side,
      -closing,
      across,
      depth + (crossing ? 1.2 : 0),
      width + (crossing ? 0.65 : 0.24),
    );
    // Hold the clearance through the pass even once the predicted boxes separate.
    if (npc.dodgeM !== 0 && Math.abs(long) < depth + 2 && Math.abs(side) < width + 0.8) {
      npc.holdSec = 0.65;
      target = npc.dodgeM;
    }
    const heavy = npc.archetype === 'heavy';
    const brakeAt = heavy
      ? 2.55
      : npc.archetype === 'hesitant'
        ? 2.3
        : npc.archetype === 'lane_changer'
          ? 1.8
          : 2;
    if (long > 0 && ttc < brakeAt + 0.8 && (closing > 0.1 || side * across < 0)) {
      npc.accelerationLimit =
        ttc > brakeAt ? 0 : ttc > 1.05 ? -(heavy ? 4 : 5.5) : -(heavy ? 7 : 9);
    }
    // Never brake for someone overtaking from behind. Only yield laterally
    // when their trajectory is parallel and there is room inside the lane.
    if (
      allowDodge &&
      ttc < brakeAt &&
      Math.abs(across) < 0.8 &&
      ((long > 0 && forward < -1) || (long < 0 && closing < -2))
    ) {
      const room = Math.max(0, (laneWidth - npc.widthM) * 0.5 - 0.19);
      const away = side + npc.dodgeM + across * ttc;
      const direction =
        npc.holdSec > 0 && npc.dodgeM !== 0 ? Math.sign(npc.dodgeM) : away > 0.05 ? -1 : 1;
      target = direction * Math.min(heavy ? 0.25 : 0.65, room);
      npc.holdSec = 0.65;
    }
  }
  const rate = (npc.holdSec > 0 ? 1.1 : 0.55) * dt;
  npc.dodgeM += clamp(target - npc.dodgeM, -rate, rate);
}
