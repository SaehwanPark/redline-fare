import type { RunningCar } from './driver';

// Attribute only new departures, and only on the side of an outward impulse.
// A nose tap along the road or a car already sliding out is not a shove.
export class DepartureLog {
  pushed = 0;
  voluntary = 0;
  private outward = 0;
  private grace = 0;
  private outside = false;
  private before = 0;
  private relative = 0;
  reset() {
    this.pushed = this.voluntary = this.outward = this.grace = this.before = this.relative = 0;
    this.outside = false;
  }
  private rx = 0;
  private rz = 0;
  private lateral(car: RunningCar) {
    const v = car.state.linearVelocity;
    return v.x * this.rx + v.z * this.rz;
  }
  prepare(car: RunningCar, other: RunningCar) {
    const p = car.loc.track.points[car.loc.index]!;
    this.rx = p.rx;
    this.rz = p.rz;
    this.before = this.lateral(car);
    this.relative = other.loc.lateral - car.loc.lateral;
  }
  update(car: RunningCar, touched: boolean) {
    this.note(
      car.loc.lateral,
      car.loc.width,
      touched,
      this.relative,
      this.before,
      this.lateral(car),
    );
  }
  note(
    side: number,
    width: number,
    touched: boolean,
    otherSide: number,
    before: number,
    after: number,
  ) {
    if (this.grace > 0) this.grace--;
    const sign = Math.sign(side);
    if (touched && otherSide * sign < -0.5 && (after - before) * sign > 0.25 && after * sign > 0) {
      this.outward = sign;
      this.grace = 60;
    }
    if (Math.abs(side) > width) {
      if (!this.outside) {
        if (this.grace > 0 && this.outward === sign) this.pushed++;
        else this.voluntary++;
        this.grace = 0;
      }
      this.outside = true;
    } else if (Math.abs(side) < width - 0.1) this.outside = false;
  }
}
