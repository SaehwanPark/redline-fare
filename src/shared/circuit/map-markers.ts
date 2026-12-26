import { sampleGhost, type GhostPlayback } from './ghost';
import type { CourseWindow } from './course-window';
import { TrackPosition, type Track } from './track';
import type { Vec3 } from '../types';

export interface MapCar {
  readonly loc: Readonly<TrackPosition>;
  readonly state: { readonly position: Readonly<Vec3> };
  readonly withdrawn?: boolean;
}

// Numbered markers use the same stable slots as the race results. The
// leader lines always end on the measured positions, including on the grid.
export class MapMarkers {
  readonly x = new Float32Array(8);
  readonly y = new Float32Array(8);
  readonly labelX = new Float32Array(8);
  readonly labelY = new Float32Array(8);
  readonly id = new Uint8Array(8);
  readonly edge = new Int8Array(8);
  private readonly pose = new Float64Array(7);
  private readonly point = { x: 0, y: 0, z: 0 };
  private readonly ghostLoc: TrackPosition;
  count = 0;
  constructor(track: Track) {
    this.ghostLoc = new TrackPosition(track, 0);
  }
  private add(m: CourseWindow, slot: number, s: number, pos: Readonly<Vec3>) {
    const i = this.count++;
    this.id[i] = slot;
    const at = m.nearest(s);
    const edge = (this.edge[i] = at < m.from ? -1 : at > m.to ? 1 : 0);
    m.project(pos.x, pos.z);
    this.x[i] = edge ? 16 + slot * 23 : m.px;
    this.y[i] = edge ? (edge > 0 ? 12 : 136) : m.py;
  }
  update(
    m: CourseWindow,
    player: Readonly<Vec3>,
    field?: readonly MapCar[],
    ghost?: GhostPlayback | null,
  ) {
    this.count = 0;
    if (field)
      for (let i = 1; i < field.length; i++) {
        const c = field[i]!;
        if (!c.withdrawn) this.add(m, i, c.loc.s, c.state.position);
      }
    if (ghost?.lap && ghost.elapsed >= 0 && ghost.elapsed <= ghost.lap.time) {
      sampleGhost(ghost.lap, ghost.elapsed, this.pose);
      const p = this.point;
      p.x = this.pose[0]!;
      p.y = this.pose[1]!;
      p.z = this.pose[2]!;
      // Stay on the ghost's own segment. Reacquire in 3D when switching
      // replays, restoring a map mid-lap or crossing a discontinuity.
      const loc = this.ghostLoc.update(p);
      if (loc.error > 144) {
        let best = Infinity,
          index = 0;
        const points = m.track.points;
        for (let j = 0; j < points.length; j++) {
          const b = points[j]!,
            d = (b.x - p.x) ** 2 + (b.y - p.y) ** 2 + (b.z - p.z) ** 2;
          if (d < best) {
            best = d;
            index = j;
          }
        }
        loc.update(p, index);
      }
      this.add(m, 0, loc.s, p);
    }
    m.project(player.x, player.z);
    for (let i = 0; i < this.count; i++) {
      let best = Infinity;
      const x = this.x[i]!,
        y = this.y[i]!;
      for (let row = 0; row < 6; row++) {
        const cy = 14 + row * 24;
        for (let col = 0; col < 9; col++) {
          const cx = 13 + col * 23;
          if ((cx - m.px) ** 2 + (cy - m.py) ** 2 < 23 * 23) continue;
          let blocked = false;
          for (let j = 0; j < i; j++)
            if (this.labelX[j] === cx && this.labelY[j] === cy) {
              blocked = true;
              break;
            }
          if (blocked) continue;
          // Prefer a neighbouring label over hiding a second car's dot.
          let score = (cx - x) ** 2 + (cy - y) ** 2;
          // Preserve fore/aft order in a queue. With only a few metres
          // between cars, a lateral offset is less ambiguous than a label
          // across the driver's arrow.
          if (Math.abs(y - m.py) > 2 && (cy - m.py) * (y - m.py) < 0) score += 4800;
          if (this.edge[i] && Math.abs(cy - y) > 12) score += 8000;
          for (let j = 0; j < this.count; j++)
            if (!this.edge[j] && (cx - this.x[j]!) ** 2 + (cy - this.y[j]!) ** 2 < 15 * 15)
              score += 540;
          if (score < best) {
            best = score;
            this.labelX[i] = cx;
            this.labelY[i] = cy;
          }
        }
      }
    }
  }
}
