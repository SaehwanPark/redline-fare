import { PerspectiveCamera } from 'three';
import type { Pose } from './shot';

// Project the two camera poses down a straight track. Interpolate
// attitude separately so the chassis can move across the frame.
export const slide: Pose = ({ camera: c, position: p, theta, length: l, seconds }) => {
  const start = new PerspectiveCamera();
  const offset = (35 * Math.PI) / 180 + theta;
  const distance = 4.7 + l;
  start.position.set(
    p.x + distance * Math.sin(offset),
    p.y + 1.28,
    p.z + distance * Math.cos(offset),
  );
  start.lookAt(p.x, p.y + 0.52, p.z);
  const t = Math.min(1, seconds / 0.82);
  const alpha = 1 - t * t * (3 - 2 * t);
  c.position.lerp(start.position, alpha);
  c.quaternion.slerp(start.quaternion, alpha);
  c.fov = (2 * Math.atan(Math.tan((c.fov * Math.PI) / 360) * (1 - 0.22 * alpha)) * 180) / Math.PI;
};
