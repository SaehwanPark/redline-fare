import type { Pose } from './shot';

// Hold a fixed radius around the car. Stop at the chase azimuth while
// there is still a little time for the driver's eye to settle.
export const arc: Pose = ({
  position: p,
  theta,
  distance: d,
  camera: c,
  seconds: s,
  length: l,
}) => {
  const u = Math.min(1, s / 0.84);
  const a = 1 - u * u * (3 - 2 * u);
  const t = theta - ((35 * Math.PI) / 180) * a;
  const arm = d + (6.1 + l - 2.25 - d) * a;
  c.position.set(p.x + Math.sin(t) * arm, p.y + 1.65 - 0.68 * a, p.z + Math.cos(t) * arm);
  c.lookAt(p.x, p.y + 0.66 - 0.26 * a, p.z);
  c.fov = c.fov + (43 - c.fov) * a;
};
