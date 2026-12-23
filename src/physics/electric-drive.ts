import type { ElectricSpec } from '../shared/presets';
import type { ElectricTelemetry } from '../shared/types';

// Only the open fraction determines both the flap angle and aerodynamic areas.
// A service-brake command overrides the actuator before this tick's load calculation.
export class ElectricDrive implements ElectricTelemetry {
  motorRpm = 0;
  motorKW = 0;
  regenKW = 0;
  regenN = 0;
  serviceN = 0;
  frictionN = 0;
  deliveredKWh = 0;
  recoveredKWh = 0;
  lossesKWh = 0;
  opening = 0;
  private steady = 0;
  wingRad = 0.37;
  // A numeric field from construction lets V8 update the charge in place
  // instead of boxing a new double on every transfer.
  energyKWh = 0;
  readonly capacityKWh: number;
  constructor(readonly spec: ElectricSpec) {
    this.energyKWh = spec.initialKWh;
    this.capacityKWh = spec.capacityKWh;
  }
  begin(speed: number, pedal: number, brake: number, lateral: number, rpm: number, dt: number) {
    this.motorRpm = rpm;
    this.motorKW = this.regenKW = 0;
    this.regenN = this.serviceN = this.frictionN = 0;
    // Brief steering corrections must not chatter the actuator. Require a
    // sustained straight to arm, then allow a wider band until the next bend.
    const armed = this.steady >= 0.55;
    const straight =
      brake === 0 &&
      speed > 35 &&
      pedal > (armed ? 0.65 : 0.8) &&
      Math.abs(lateral) < (armed ? 4.5 : 3);
    this.steady = straight ? Math.min(0.55, this.steady + dt) : 0;
    this.opening =
      brake > 0
        ? 0
        : this.steady >= 0.55
          ? Math.min(1, this.opening + 4 * dt)
          : Math.max(0, this.opening - 10 * dt);
    this.wingRad = 0.37 - 0.335 * this.opening;
  }
  // Mechanical energy at the motor shaft. Electrical losses appear once,
  // at the battery boundary. Torque must fall to zero at empty even at rest.
  supply(requestKW: number, dt: number) {
    if (!this.energyKWh) return 0;
    const step = dt / 3600;
    const taken = Math.min(this.energyKWh, (requestKW * step) / this.spec.efficiency);
    this.energyKWh -= taken;
    const delivered = taken * this.spec.efficiency;
    this.deliveredKWh += delivered;
    this.lossesKWh += taken - delivered;
    this.motorKW = Math.min(requestKW, delivered / step);
    return requestKW > 0 ? Math.min(1, this.motorKW / requestKW) : 1;
  }
  // Exhaust energy can charge the DC bus only up to the remaining room.
  // It is accounted for once, independently of wheel regeneration.
  harvest(requestKW: number, dt: number) {
    const time = dt / 3600;
    const stored = Math.min(
      this.capacityKWh - this.energyKWh,
      requestKW * time * this.spec.recovery,
    );
    const recovered = stored / this.spec.recovery;
    this.recoveredKWh += recovered;
    this.lossesKWh += recovered - stored;
    this.energyKWh += stored;
    return recovered / time;
  }
  // Allocate only service braking actually transmitted by a grounded tyre
  // after ABS and combined-slip limits. Friction fills the remainder.
  blend(force: number, speed: number, dt: number, motorLimitN: number) {
    this.serviceN += force;
    let recovered = 0;
    if (speed > 2 && this.motorKW === 0 && this.energyKWh < this.capacityKWh) {
      const room = ((this.capacityKWh - this.energyKWh) * 3600) / (dt * this.spec.recovery);
      const kw = Math.min(
        (Math.min(force, motorLimitN) * speed) / 1000,
        Math.max(0, this.spec.chargeKW - this.regenKW),
        room,
      );
      recovered = (kw * 1000) / speed;
      const input = (kw * dt) / 3600;
      this.regenKW += kw;
      this.regenN += recovered;
      this.recoveredKWh += input;
      this.lossesKWh += input * (1 - this.spec.recovery);
      this.energyKWh = Math.min(this.capacityKWh, this.energyKWh + input * this.spec.recovery);
    }
    this.frictionN += force - recovered;
  }
}
