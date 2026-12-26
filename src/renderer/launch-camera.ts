import { Vector3, type PerspectiveCamera } from 'three';
import type { RawInputFrame } from '../shared/types';
import type { ChaseClearance } from './chase-clearance';

const duration = 0.83;
const quarter = (35 * Math.PI) / 180;

/** A render-only overlay on the live chase. It never moves the follow
 * spring and never owns an input, physics tick or session clock. */
export class LaunchCamera {
  private elapsed = duration;
  private lens = 0;
  private halfLength = 0;
  private readonly eye = new Vector3();
  private readonly forward = new Vector3();

  get active() {
    return this.elapsed < duration;
  }

  begin(halfLength: number) {
    this.halfLength = halfLength;
    this.elapsed = 0;
  }

  skip() {
    this.elapsed = duration;
  }

  onInput(raw: Readonly<RawInputFrame>) {
    if (
      this.active &&
      (raw.throttle ||
        raw.brake ||
        raw.steer ||
        raw.handbrake ||
        raw.gearShiftRequest ||
        raw.freelookYaw ||
        raw.freelookPitch ||
        raw.mouseSteerNorm)
    )
      this.skip();
  }

  /** Undo the overlay's lens before the normal camera updates. */
  restore(camera: PerspectiveCamera) {
    if (!this.lens) return;
    camera.fov = this.lens;
    this.lens = 0;
    camera.updateProjectionMatrix();
  }

  show(camera: PerspectiveCamera, body: Vector3, dt: number, clearance?: ChaseClearance) {
    if (!this.active) return;
    const eye = this.eye.subVectors(camera.position, body);
    const distance = Math.sqrt(eye.x * eye.x + eye.z * eye.z);
    if (distance < 5 || camera.aspect < 1.1) {
      this.skip();
      return;
    }
    const turn = Math.atan2(eye.x, eye.z);
    const height = eye.y;
    const pitch = Math.asin(-camera.getWorldDirection(this.forward).y);
    const a = 1 - this.elapsed / duration;
    const b = 1 - a;
    const u = a * a * a,
      v = 3 * b * a * a,
      w = 3 * b * b * a,
      z = b * b * b;
    const start = (4.47 + this.halfLength) * Math.max(1, 1.55 / camera.aspect);
    const side = start * Math.sin(quarter) * (u + 0.91 * v + 0.04 * w);
    const rear =
      start * Math.cos(quarter) * (u + v) + 0.95 * v + (distance + 0.32) * w + distance * z;
    const up = 0.91 * u + 0.85 * v + (height + 0.28) * w + height * z;
    const sin = Math.sin(turn),
      cos = Math.cos(turn);
    eye.set(body.x + rear * sin + side * cos, body.y + up, body.z + rear * cos - side * sin);
    if (clearance && !clearance.hasRoom(body, eye)) {
      this.skip();
      return;
    }
    // Solve for a projected center so the final framing matches the
    // current car, roadway, aspect and choice of chase distance.
    const radius = Math.sqrt(side * side + rear * rear);
    const end =
      Math.tan(Math.atan2(height, distance) - pitch) / Math.tan((camera.fov * Math.PI) / 360);
    const line = 0.16 * u + 0.22 * v + (w + z) * end;
    this.lens = camera.fov;
    camera.fov = this.lens * (z + w) + 42 * (u + v);
    const angle = Math.atan2(up, radius) - Math.atan(line * Math.tan((camera.fov * Math.PI) / 360));
    camera.position.copy(eye);
    camera.lookAt(body.x, body.y + up - radius * Math.tan(angle), body.z);
    camera.updateProjectionMatrix();
    this.elapsed += Math.max(0, dt);
  }
}
