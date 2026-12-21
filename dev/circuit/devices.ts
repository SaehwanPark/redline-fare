import type { VehicleSnapshot, RawInputFrame } from '../../src/shared/types';
import type { VehiclePreset } from '../../src/shared/presets';
import { clamp, smoothstep } from '../../src/shared/math';
import { MouseSteering, MOUSE_STEP } from '../../src/input/mouse-steering';
import { keyThrottle } from '../../src/input/key-throttle';
import { DEFAULT_SETTINGS } from '../../src/shared/driver-settings';

export const devices = ['analog', 'keyboard', 'mouse'] as const;
export type Device = (typeof devices)[number];

// Sample the virtual device at 60 Hz, then apply the game's 120 Hz pedal
// and steering curves. Keep the raw input tape after this conversion.
export class DeviceInput {
  movementX = 0;
  private readonly mouse: MouseSteering;
  private readonly response = DEFAULT_SETTINGS.mouse / 100;
  private pedal = 0;
  private steer = 0;
  private command = 0;
  private brake = 0;
  accelerate = false;
  private analogPedal = 0;
  constructor(
    private readonly device: Device,
    private readonly spec: VehiclePreset,
  ) {
    this.mouse = new MouseSteering(spec.assist);
  }
  update(u: RawInputFrame, v: Readonly<VehicleSnapshot>) {
    const a = this.spec.assist;
    if (v.tick % 2 === 0) {
      this.accelerate = u.throttle > 0.11;
      this.brake = this.device === 'analog' ? u.brake : Number(u.brake > 0.13);
      this.analogPedal = u.throttle;
      if (this.device === 'keyboard') {
        // Use the same target angle as the analog driver but choose only an
        // actual left/right key or neutral. Predict the keyboard's rate limit.
        const target =
          u.steer * (1 + 1.45 * smoothstep(8, 15, v.speedMs) * (1 - Math.abs(u.steer)) ** 3);
        const halfStep = a.steerRiseRate / 120;
        this.steer =
          Math.abs(target) > halfStep &&
          (Math.sign(target) !== Math.sign(this.command) ||
            Math.abs(this.command) < Math.abs(target) - halfStep)
            ? Math.sign(target)
            : 0;
      } else if (this.device === 'mouse') {
        const target = clamp(
          (-Math.sign(u.steer) * Math.abs(u.steer) ** (1 / a.mouseSteerExponent)) /
            a.mouseSteerSensitivity,
          -1,
          1,
        );
        this.movementX = clamp(
          Math.round((target - this.mouse.position) / (MOUSE_STEP * this.response)),
          -70,
          70,
        );
        this.mouse.move(this.movementX, this.response);
      } else this.steer = u.steer;
    }
    if (this.device === 'mouse') {
      this.mouse.advance();
      u.mouseSteerNorm = this.mouse.position;
      this.steer = this.mouse.steer;
    }
    u.isDigitalSteer = this.device === 'keyboard';
    if (u.isDigitalSteer) {
      const rate =
        this.steer === 0 || Math.sign(this.command) !== Math.sign(this.steer)
          ? a.steerReturnRate
          : a.steerRiseRate;
      this.command += clamp(this.steer - this.command, -rate / 120, rate / 120);
    }
    u.steer = this.steer;
    u.brake = this.brake;
    this.pedal =
      this.accelerate && this.brake === 0 && this.device !== 'analog'
        ? keyThrottle(this.pedal, v, u.steer)
        : 0;
    u.throttle = this.device === 'analog' ? this.analogPedal : this.pedal;
  }
}
