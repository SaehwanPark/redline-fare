import { createHash } from 'node:crypto';
import type { SkillsTest } from '../../src/core/skills-test';
import { gates, platform, type Section } from '../../src/data/skills-course';
import { FIXED_DT, type RawInputFrame } from '../../src/shared/types';
import { yawFromQuat } from '../../src/shared/math';

const degrees = 180 / Math.PI;
const round = (n: number) => Number(n.toFixed(5));

export class CourseMeter {
  private readonly trace = createHash('sha256');
  private readonly values = new Float64Array(10);
  private readonly v;
  private readonly split;
  private peakSpin = 0;
  private spinTicks = 0;
  private tcsTicks = 0;
  private brakeEntry = 0;
  private absTicks = 0;
  private brakeError = 0;
  private yaw = 0;
  private slip = 0;
  private distance = 0;
  private angle = 0;
  private exit = 0;
  private recovery = 0;
  private stable = 0;
  private lateral = 0;
  private entry = 0;
  private readonly cleared: number[] = [];

  constructor(private readonly test: SkillsTest) {
    this.v = test.sim.getSnapshot();
    this.split = test.sim.getPreset().drivetrain.frontTorqueSplit;
  }

  before(section: Section, input: Readonly<RawInputFrame>) {
    if (section !== 'brake') return;
    if (input.throttle > 0 && this.v.speedKmh > 20) {
      this.brakeEntry = this.absTicks = 0;
    }
    if (!this.brakeEntry && input.brake && this.v.speedKmh > 15) this.brakeEntry = this.v.speedKmh;
  }

  after(section: Section) {
    const { test, v } = this;
    const { x, y, z } = v.position;
    const yawRate = Math.abs(v.yawRateRadS);
    const slip = Math.abs(v.slipAngleDeg);
    // Include each tick, even when endpoint and aggregate measurements agree.
    this.values.set([
      x,
      y,
      z,
      v.speedMs,
      v.yawRateRadS,
      v.slipAngleDeg,
      +v.tcsActive,
      +v.absActive,
      test.index,
      test.score,
    ]);
    this.trace.update(this.values);
    if (test.index > this.cleared.length || test.done || test.fault === 'score')
      this.cleared.push(v.tick);
    if (section === 'launch' && (!test.acceleration || v.simTimeSec <= test.acceleration + 1e-6)) {
      let spin = 0;
      for (let i = 0; i < 4; i++) {
        const wheel = v.wheels[i]!;
        if (wheel.grounded && (i < 2 ? this.split > 0 : this.split < 1))
          spin = Math.max(spin, wheel.slipRatio);
      }
      this.peakSpin = Math.max(this.peakSpin, spin);
      if (spin > 0.28) this.spinTicks++;
      if (v.tcsActive) this.tcsTicks++;
    }
    if (section === 'brake') {
      if (this.brakeEntry && v.absActive) this.absTicks++;
      if (test.section !== section) {
        const box = gates[1]!;
        this.brakeError = Math.hypot(x - box.x, z - box.z);
      }
    }
    if (section === 'slalom' || section === 'turns' || section === 'bends') {
      this.yaw = Math.max(this.yaw, yawRate);
      this.slip = Math.max(this.slip, slip);
    }
    if (section === 'turns') {
      if (yawRate > 0.14) {
        this.distance += v.speedMs * FIXED_DT;
        this.angle += yawRate * FIXED_DT;
      }
      this.exit = v.speedKmh;
    }
    if (section === 'mixed') {
      if (x > 0 && this.stable < 60) {
        this.recovery++;
        const straight = Math.abs(yawFromQuat(v.rotation) - platform.yawRad) < 3 / degrees;
        this.stable = straight && yawRate < 0.05 && slip < 2 ? this.stable + 1 : 0;
      }
      if (x <= 0) this.lateral = Math.max(this.lateral, Math.abs(z - platform.pos.z));
    }
    if (test.aligning && !this.entry) this.entry = Math.abs(z - platform.pos.z);
  }

  finish() {
    const { v, test } = this;
    const metrics = {
      accelerationSec: round(test.acceleration),
      peakSpin: round(this.peakSpin),
      spinSec: round(this.spinTicks * FIXED_DT),
      tcsSec: round(this.tcsTicks * FIXED_DT),
      brakeEntryKmh: round(this.brakeEntry),
      brakingM: round(test.braking),
      absSec: round(this.absTicks * FIXED_DT),
      brakeErrorM: round(this.brakeError),
      yawDegS: round(this.yaw * degrees),
      bodySlipDeg: round(this.slip),
      radiusM: this.angle ? round(this.distance / this.angle) : 0,
      exitKmh: round(this.exit),
      recoverySec: this.stable === 60 ? round(this.recovery * FIXED_DT) : -1,
      lateralM: round(this.lateral),
      arrivalLateralM: round(this.entry),
      stopErrorM: round(Math.hypot(v.position.x - platform.pos.x, v.position.z - platform.pos.z)),
    };
    return {
      ticks: v.tick,
      gates: this.cleared,
      score: test.score,
      metrics,
      trace: this.trace.digest('hex'),
    };
  }
}
