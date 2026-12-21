import { wrapAngleRad } from './math';

/** Conservative chase view in the horizontal plane. No renderer, frame rate
 * or occlusion queries enter the deterministic simulation. */
export class DrivingView {
  private x = 0;
  private z = -1;
  private yaw = 0;
  private turning = 0;
  private ready = false;
  reset() {
    this.ready = false;
    this.turning = 0;
  }
  update(fx: number, fz: number, look: number, dt: number) {
    const yaw = Math.atan2(-fx, -fz) + look;
    // Delay spawns as well as removals while the camera catches up to a turn.
    this.turning =
      this.ready && Math.abs(wrapAngleRad(yaw - this.yaw)) > dt * 0.65
        ? 0.55
        : Math.max(0, this.turning - dt);
    this.ready = true;
    this.yaw = yaw;
    this.x = -Math.sin(yaw);
    this.z = -Math.cos(yaw);
  }
  protects(dx: number, dz: number) {
    if (!this.ready || this.turning > 0) return true;
    const along = dx * this.x + dz * this.z;
    const across = Math.abs(dx * this.z - dz * this.x);
    // ~75 degrees each side, plus chase distance, car length and smoothing.
    return along + 16 >= across * 0.26;
  }
}
