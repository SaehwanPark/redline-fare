import type { Pose } from './shot';

// Curve above the outer rear fender before coming to the center.
// Two independent vertical controls keep the lens above the spoiler.
export const spline: Pose = ({
  camera: c,
  position: p,
  theta: y,
  distance: d,
  height: h,
  pitch,
  length,
  seconds,
}) => {
  const a = 1 - Math.min(1, seconds / 0.83);
  const b = 1 - a;
  const u = a * a * a,
    v = 3 * b * a * a,
    w = 3 * b * b * a,
    z = b * b * b;
  const offset = (35 * Math.PI) / 180;
  const sx = (4.47 + length) * Math.sin(offset),
    sz = (4.47 + length) * Math.cos(offset);
  const x = sx * (u + 0.91 * v + 0.04 * w);
  const back = sz * u + (sz + 0.95) * v + (d + 0.32) * w + d * z;
  const eye = 0.91 * u + 0.85 * v + (h + 0.28) * w + h * z;
  const radius = Math.sqrt(x * x + back * back);
  const q = Math.atan2(x, back) + y;
  const line = Math.tan(Math.atan2(h, d) - pitch) / Math.tan((c.fov * Math.PI) / 360);
  c.fov = c.fov * (z + w) + 42 * (u + v);
  const aim = 0.16 * u + 0.22 * v + (w + z) * line;
  c.position.set(p.x + radius * Math.sin(q), p.y + eye, p.z + radius * Math.cos(q));
  c.lookAt(
    p.x,
    p.y +
      eye -
      radius *
        Math.tan(Math.atan2(eye, radius) - Math.atan(aim * Math.tan((c.fov * Math.PI) / 360))),
    p.z,
  );
};
