import type { Pose } from './shot';

// Present the whole silhouette from a low, stationary offset.
// On departure, reveal the complete playable road in one cut.
export const cut: Pose = ({ position: p, theta, camera: c, seconds: s, length: l }) => {
  if (s >= 0.58) return;
  const t = theta + (35 * Math.PI) / 180;
  const r = 4.45 + l;
  c.position.set(p.x + Math.sin(t) * r, p.y + 0.8, p.z + Math.cos(t) * r);
  c.lookAt(p.x, p.y + 0.29, p.z);
  c.fov = 39;
};
