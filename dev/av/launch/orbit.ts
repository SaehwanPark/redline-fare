import type { Pose } from './shot';

// Use a polar arm with zero velocity and acceleration at both ends.
// Interpolate vertical screen position in normalized device coordinates.
export const orbit: Pose = ({
  camera,
  position,
  theta,
  distance,
  height,
  pitch,
  length,
  seconds,
}) => {
  const t = 1 - Math.min(1, seconds / 0.84);
  const a = t * t * t * (10 + t * (6 * t - 15));
  const yaw = theta - (a * 35 * Math.PI) / 180;
  const radius = distance + (length + 4.04 - distance) * a;
  const up = height + (0.94 - height) * a;
  const endLine =
    Math.tan(Math.atan2(height, distance) - pitch) / Math.tan((camera.fov * Math.PI) / 360);
  const line = endLine + (0.22 - endLine) * a;
  camera.fov += a * (44 - camera.fov);
  const angle = Math.atan2(up, radius) - Math.atan(line * Math.tan((camera.fov * Math.PI) / 360));
  camera.position.set(
    position.x + radius * Math.sin(yaw),
    position.y + up,
    position.z + radius * Math.cos(yaw),
  );
  camera.lookAt(position.x, position.y + up - radius * Math.tan(angle), position.z);
};
