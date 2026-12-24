import type { RunningCar, Tactic } from './driver';
import type { Track } from '../../shared/circuit/track';

function clearRun(track: Track, car: RunningCar, side: number, target: number, distance: number) {
  const { points } = track,
    p = points[car.loc.index]!;
  for (let i = car.loc.index; i < points.length; i++) {
    const q = points[i]!;
    if (q.s >= track.length || p.rx * q.rx + p.rz * q.rz < 0.978) return false;
    const room = (side > 0 ? q.right : q.left) - target - car.spec.halfWidthM;
    if (room < 0.18 || room + q.runoff < 0.85) return false;
    if (q.s - car.loc.s >= distance) return true;
  }
  return false;
}

// Plan from bumper gaps and road metres. Only steering and pedal requests
// change. The lead car keeps its own line when the chaser starts an attack.
export class MountainLine {
  tactic: Tactic = 'line';
  limit = Infinity;
  private side = 0;
  reset() {
    this.side = 0;
    this.tactic = 'line';
    this.limit = Infinity;
  }
  choose(track: Track, car: RunningCar, other: RunningCar, limit: number, closingSpeed: number) {
    this.limit = limit;
    const gap = other.loc.s - car.loc.s,
      clear = car.spec.halfLengthM + other.spec.halfLengthM,
      width = car.spec.halfWidthM + other.spec.halfWidthM,
      across = car.loc.lateral - other.loc.lateral,
      speed = car.state.speedMs,
      front = other.state.speedMs,
      closing = speed - front;
    const point = track.points[car.loc.index]!;
    const edge = Math.min(point.left, point.right) - car.spec.halfWidthM - 0.24;
    if (Math.abs(gap) < clear + 2 && Math.abs(across) > width * 0.62) {
      this.tactic = 'alongside';
      this.side = Math.sign(across);
      return (
        this.side * Math.min(edge, Math.max(1.32, this.side * other.loc.lateral + width + 0.36))
      );
    }
    if (gap < 0 || gap > Math.max(34, 1.5 * speed)) {
      this.side = 0;
      this.tactic = gap < -clear && gap > -22 ? 'defend' : 'line';
      return this.tactic === 'defend' ? -0.55 : 0;
    }
    const side = this.side || (other.loc.lateral > 0 ? -1 : 1);
    const target = Math.max(1.4, side * other.loc.lateral + width + 0.32);
    const seconds = (gap + clear + 2) / Math.max(1, closing);
    const distance = Math.max(58, speed * Math.min(6, seconds + 1));
    const open = target <= edge && clearRun(track, car, side, target, distance);
    const canPass = gap > clear + 3 && closing > closingSpeed && limit >= speed - 1 && seconds < 5;
    if (open && (canPass || (this.side && closing > 0))) {
      this.side = side;
      this.tactic = 'attack';
      if (side * across < width + 0.12)
        this.limit = Math.min(limit, front + Math.max(0, gap - clear - 1) * 0.5);
      return side * target;
    }
    this.tactic = this.side ? 'return' : 'follow';
    this.side = 0;
    const room = gap - clear - 1.8;
    const allowed = Math.min(Math.sqrt(Math.max(0, room) * 8), 0.7 * (room - speed * 0.32));
    this.limit = Math.min(limit, Math.max(0, front + allowed));
    return 0;
  }
}
