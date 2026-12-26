import type { Pose } from './shot';

// Place the car on a moving screen line. Determine the pitch last.
export const anchor: Pose = ({
  camera: c,
  position: p,
  theta,
  distance: d,
  height: h,
  pitch,
  length,
  seconds,
}) => {
  const to = Math.min(1, seconds / 0.84);
  const t = 0.5 + Math.cos(to * Math.PI) * 0.5;
  const yaw = theta - t * ((35 * Math.PI) / 180);
  const radius = d + (4.18 + length - d) * t;
  const above = h + (1.02 - h) * t;
  const end = Math.tan(Math.atan2(h, d) - pitch) / Math.tan((c.fov * Math.PI) / 360);
  const line = end + (0.23 - end) * t;
  c.fov = c.fov + (44 - c.fov) * t;
  const aim = Math.atan2(above, radius) - Math.atan(line * Math.tan((c.fov * Math.PI) / 360));
  c.position.set(p.x + Math.sin(yaw) * radius, p.y + above, p.z + Math.cos(yaw) * radius);
  c.lookAt(p.x, p.y + above - radius * Math.tan(aim), p.z);
};
