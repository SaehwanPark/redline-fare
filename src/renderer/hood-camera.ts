import { Euler, Quaternion, Vector3, type PerspectiveCamera } from 'three';
import { expDamp } from '../shared/math';
import { VEHICLE_PRESETS } from '../shared/presets';
import type { VehicleSnapshot } from '../shared/types';

/** Keep the mount on the interpolated body. Only damp the pitch and
 * roll of the sightline so steering and looking around stay immediate. */
export class HoodCamera {
  private readonly angles = new Euler(0, 0, 0, 'YXZ');
  private readonly tilt = new Quaternion();
  private readonly aim = new Vector3();
  private pitch = 0;
  private roll = 0;
  private ready = false;

  reset() {
    this.ready = false;
  }

  update(
    camera: PerspectiveCamera,
    v: Readonly<VehicleSnapshot>,
    position: Vector3,
    rotation: Quaternion,
    dt: number,
    reduced: boolean,
    noseM?: number,
  ) {
    const pose = this.angles.setFromQuaternion(rotation, 'YXZ');
    const follow = reduced ? 8 : 16;
    this.pitch = this.ready ? expDamp(this.pitch, pose.x, follow, dt) : pose.x;
    this.roll = this.ready ? expDamp(this.roll, pose.z, follow, dt) : pose.z;
    this.ready = true;
    pose.x = this.pitch;
    pose.z = this.roll * (reduced ? 0.35 : 0.75);
    this.tilt.setFromEuler(pose);

    // Fix the distance to the front lip across long and short cars.
    const front = noseM ?? VEHICLE_PRESETS[v.presetId].halfLengthM;
    camera.position
      .set(0, v.track ? 0.697 : 0.615, (v.track ? 1.24 : 1.36) - front)
      .applyQuaternion(rotation)
      .add(position);
    const yaw = v.freelookYaw;
    this.aim
      .set(-Math.sin(yaw), -0.075 + v.freelookPitch, -Math.cos(yaw))
      .applyQuaternion(this.tilt)
      .add(camera.position);
    camera.up.set(0, 1, 0).applyQuaternion(this.tilt);
    camera.lookAt(this.aim);
  }
}
