import type { VehiclePreset } from '../shared/presets';
import type { MeshBatch, Point } from './mesh-batch';

// The arch plane is local to the coachwork, not the road. Leave room for
// the tread and the swept leading shoulder during pitch and steering.
// Chassis-space offset of the independently drawn circuit panels.
export const trackBodyY = 0.351;
export const archSegments = 20;
export const rolledLip = 0.014;
export function wheelOpening(p: VehiclePreset) {
  if (p.track?.model === 'evo') return { y: -0.17 - trackBodyY, radius: p.wheelRadiusM + 0.103 };
  if (p.track?.model === 'one') return { y: -0.188 - trackBodyY, radius: p.wheelRadiusM + 0.1 };
  if (p.track?.model === 'idr') return { y: -0.168 - trackBodyY, radius: p.wheelRadiusM + 0.102 };
  const sport = p.id.startsWith('fr_') || p.id.startsWith('rr_');
  const y = p.id.startsWith('rr_') ? -0.611 : sport ? -0.636 : -0.683;
  return { y, radius: p.wheelRadiusM + (p.id === 'ff_compact' ? 0.116 : 0.1) };
}

const ink = 0x10151e;
export function lowerFlank(p: VehiclePreset, side: number, paint: MeshBatch, trim: MeshBatch) {
  const w = p.halfWidthM,
    l = p.halfLengthM;
  const { radius, y } = wheelOpening(p);
  const belt = -0.164,
    low = -0.755;
  const outline: Point[] = [[side * (w - 0.043), low, -l + 0.17]];
  const dark = p.id.startsWith('awd_');
  const outer = dark ? trim : paint;
  for (const z of [-p.frontAxleZM, p.rearAxleZM]) {
    const line = (i: number, dr: number, inset: number): Point => {
      const angle = (i * Math.PI) / archSegments;
      return [
        side * (w - inset),
        y + (radius + dr) * Math.sin(angle),
        z - (radius + dr) * Math.cos(angle),
      ];
    };
    for (let j = 0; j <= archSegments; j++) {
      outline.push(line(j, 0, 0.024));
      if (j === archSegments) break;
      const a = side > 0 ? j : j + 1,
        b = side > 0 ? j + 1 : j;
      outer.quad(
        dark ? 0x303844 : 0xffffff,
        line(a, -rolledLip, -0.017),
        line(a, 0.01, -0.005),
        line(b, 0.01, -0.005),
        line(b, -rolledLip, -0.017),
      );
      outer.quad(
        dark ? ink : 0xc5cede,
        line(a, 0.01, -0.005),
        line(a, 0.028, 0.014),
        line(b, 0.028, 0.014),
        line(b, 0.01, -0.005),
      );
      trim.quad(
        ink,
        line(a, -rolledLip, 0.245),
        line(a, -rolledLip, -0.017),
        line(b, -rolledLip, -0.017),
        line(b, -rolledLip, 0.245),
      );
    }
    if (z < 0) {
      outline.push(
        [side * (w - 0.024), low, z + radius + 0.028],
        [side * (w - 0.024), low, p.rearAxleZM - radius - 0.028],
      );
    }
  }
  outline.push([side * (w - 0.043), low, l - 0.17]);
  const waist = (p: Point): Point => [side * w, belt, p[2]];
  for (let j = 1; j < outline.length; j++) {
    const a = outline[side > 0 ? j - 1 : j]!,
      b = outline[side > 0 ? j : j - 1]!;
    paint.quad(0xe6edfc, a, waist(a), waist(b), b);
  }

  // A turn under the rocker, a narrow highlight and recessed door shut lines.
  const front = -p.frontAxleZM + radius + 0.032,
    rear = p.rearAxleZM - radius - 0.032;
  const span = rear - front,
    centre = (front + rear) * 0.5;
  trim.box(ink, [0.094, 0.086, span + 0.07], [side * (w - 0.057), low + 0.009, centre]);
  const point = (z: number, y: number, d: number): Point => [
    side * (w + d + 0.024 * Math.min(0, (y - belt) / (belt - low))),
    y,
    z,
  ];
  const ridge = (ya: number, yb: number, da: number, db: number, tint: number) => {
    const a = side > 0 ? front : rear,
      b = side > 0 ? rear : front;
    paint.quad(tint, point(a, ya, da), point(a, yb, db), point(b, yb, db), point(b, ya, da));
  };
  ridge(-0.687, -0.645, 0.008, 0.016, 0xadbbd0);
  ridge(-0.645, -0.523, 0.016, 0.001, 0xebf4ff);
  ridge(-0.384, -0.328, 0.001, 0.013, 0x94a4bd);
  ridge(-0.328, -0.309, 0.013, 0.007, 0xffffff);

  const twoDoor = p.id.startsWith('fr_') || p.id.startsWith('rr_');
  for (const z of twoDoor ? [front + 0.033, 0.258] : [front + 0.033, 0.258, rear - 0.025]) {
    const end = z > 0.3 ? 1.112 : z < 0 ? z - 0.026 : 0.243;
    const seams = [
      point(z, -0.684, 0.016),
      point(z, -0.645, 0.019),
      point(z, -0.518, 0.004),
      point(z, -0.385, 0.005),
      point(z, -0.328, 0.017),
      point(z + (end - z) * 0.16, -0.299, 0.009),
      point(z + (end - z) * 0.68, -0.267, 0.007),
      point(end, -0.218, 0.013),
      point(end, -0.162, 0.007),
      [side * (w - 0.004), -0.108, end] as Point,
      [side * (w - 0.022), -0.074, end] as Point,
      [side * (w - 0.041), -0.053, end] as Point,
      [side * (w - 0.07), -0.026, end] as Point,
    ];
    const shift = ([x, y, z]: Point): Point => [x, y, z + side * 0.009];
    for (let j = 1; j < seams.length; j++) {
      const a = seams[j - 1]!,
        b = seams[j]!;
      trim.quad(0x252c39, a, b, shift(b), shift(a));
    }
  }
}
