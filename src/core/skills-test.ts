import {
  CENTER_SEED,
  gates,
  limits,
  platform,
  sectionSpawn,
  start,
  type Section,
} from '../data/skills-course';
import {
  CURB_STOP_ALIGN_SEC,
  CURB_STOP_TOTAL_SEC,
  CURB_STOP_THROTTLE_CANCEL_THRESHOLD,
  easeAlignT,
  isInsideCurbZone,
  lerpAngleShortest,
} from '../dispatch/curb-stop';
import { yawFromQuat } from '../shared/math';
import { FIXED_DT, type RawInputFrame } from '../shared/types';
import type { HeadlessSimulation } from './simulation';

export function grade(score: number) {
  return score >= 95 ? 'S' : score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 60 ? 'C' : 'F';
}
export type Fault = 'slow' | 'brake' | 'miss' | 'crash' | 'fast' | 'stop' | 'score';
export type CenterSubject = Section | 'all' | 'free';

export class SkillsTest {
  index = 0;
  score = 100;
  retries = 0;
  fault: Fault | null = null;
  done = false;
  elapsed = 0;
  acceleration = 0;
  braking = 0;
  topSpeed = 0;
  private brakeStart = 0;
  private startTime = -1;
  private contactCount = 0;
  private cones = 0;
  private overspeed = 0;
  private stopTime = 0;
  private stopX = 0;
  private stopZ = 0;
  private stopY = 0;
  private stopYaw = 0;
  private brakeHold = 0;
  private checkpointScore = 100;
  private checkpointSpeed = 0;
  private checkpointTime = 0;
  private readonly curb = {
    anchor: platform,
    carX: 0,
    carZ: 0,
    carFwdX: 0,
    carFwdZ: 0,
    speedKmh: 0,
    brakeActive: false,
    brakeHoldSec: 0,
  };
  constructor(
    readonly sim: HeadlessSimulation,
    readonly subject: CenterSubject = 'all',
  ) {
    if (subject !== 'all' && subject !== 'free') this.restart();
  }
  get gate() {
    return gates[this.index]!;
  }
  get section() {
    return this.gate.section;
  }
  get limit() {
    return limits[this.section];
  }
  get passed() {
    return this.done && this.subject === 'all' && this.score >= 60;
  }
  get aligning() {
    return this.stopTime > 0;
  }
  restart() {
    const section =
      this.subject === 'all' && this.fault !== 'score' && !this.done
        ? this.section
        : this.subject === 'all' || this.subject === 'free'
          ? 'launch'
          : this.subject;
    const reset = section === 'launch' || this.subject !== 'all';
    if (this.fault) this.retries++;
    if (this.done || this.fault === 'score') this.retries = 0;
    this.index = gates.findIndex((g) => g.section === section);
    this.done = false;
    this.fault = null;
    if (reset) this.checkpointScore = 100;
    this.score = this.checkpointScore;
    this.elapsed = reset ? 0 : this.checkpointTime;
    this.topSpeed = reset ? 0 : this.checkpointSpeed;
    this.startTime = -1;
    if (reset) this.acceleration = 0;
    if (reset || section === 'brake') this.braking = 0;
    this.brakeStart =
      this.contactCount =
      this.cones =
      this.overspeed =
      this.stopTime =
      this.brakeHold =
        0;
    this.sim.endKinematicPose();
    this.sim.reset(CENTER_SEED);
    const pose = sectionSpawn(section);
    if (section !== 'launch') this.sim.teleportToPose(pose.x, pose.z, pose.yaw);
  }
  step(input: Readonly<RawInputFrame>) {
    if (this.fault || this.done) return;
    this.sim.step(input);
    const v = this.sim.getSnapshot();
    const { x, y, z } = v.position;
    if (this.aligning) {
      this.stopTime += FIXED_DT;
      const t = easeAlignT(this.stopTime / CURB_STOP_ALIGN_SEC);
      this.sim.setKinematicPose(
        this.stopX + (platform.pos.x - this.stopX) * t,
        this.stopY,
        this.stopZ + (platform.pos.z - this.stopZ) * t,
        lerpAngleShortest(this.stopYaw, platform.yawRad, t),
      );
      if (
        this.stopTime >= CURB_STOP_TOTAL_SEC ||
        (this.stopTime > CURB_STOP_ALIGN_SEC + FIXED_DT &&
          input.throttle >= CURB_STOP_THROTTLE_CANCEL_THRESHOLD)
      ) {
        this.sim.endKinematicPose();
        this.stopTime = 0;
        this.complete();
      }
      return;
    }
    if (this.startTime < 0 && input.throttle > 0) this.startTime = this.elapsed;
    if (this.startTime >= 0) this.elapsed += FIXED_DT;
    this.topSpeed = Math.max(this.topSpeed, v.speedKmh);
    if (!this.acceleration && v.speedKmh >= 50) this.acceleration = this.elapsed - this.startTime;
    if (this.subject === 'free') return;
    const gate = this.gate;
    const prev = this.index === 0 ? start : gates[this.index - 1]!;
    const dx = gate.x - prev.x,
      dz = gate.z - prev.z;
    const length = Math.hypot(dx, dz);
    const along = ((x - prev.x) * dx + (z - prev.z) * dz) / length;
    const cross = Math.abs((x - prev.x) * dz - (z - prev.z) * dx) / length;
    if (v.totalCollisions > this.contactCount) {
      this.contactCount = v.totalCollisions;
      if (v.lastImpulseNs > 4800) {
        this.fault = 'crash';
        return;
      }
      this.score -= 4;
    }
    if (v.destructiblesHit > this.cones) {
      this.cones = v.destructiblesHit;
      this.score -= 2;
    }
    if (v.speedKmh > this.limit + 2) {
      if (++this.overspeed === 60) this.score -= 6;
      if (this.overspeed >= 120 && v.speedKmh > this.limit + 15) {
        this.fault = 'fast';
        return;
      }
    } else this.overspeed = 0;
    if (cross > 10 || along < (this.index === 1 ? -35 : -12)) {
      this.fault = 'miss';
      return;
    }
    if (gate.section === 'platform') {
      const c = this.curb;
      const yaw = yawFromQuat(v.rotation);
      c.carX = x;
      c.carZ = z;
      c.carFwdX = -Math.sin(yaw);
      c.carFwdZ = -Math.cos(yaw);
      c.speedKmh = v.speedKmh;
      c.brakeActive = input.brake > 0.1;
      this.brakeHold = c.brakeActive ? this.brakeHold + FIXED_DT : 0;
      c.brakeHoldSec = this.brakeHold;
      if (isInsideCurbZone(c)) {
        this.stopX = x;
        this.stopY = y;
        this.stopZ = z;
        this.stopYaw = yaw;
        this.stopTime = FIXED_DT;
        this.sim.beginKinematicPose(x, y, z, yaw);
      } else if (along > length + 5) this.fault = 'stop';
      return;
    }
    if (gate.section === 'brake') {
      if (input.throttle > 0 && v.speedKmh > 20) this.brakeStart = 0;
      if (!this.brakeStart && input.brake > 0 && v.speedKmh > 15) this.brakeStart = z;
      if (z < 136 || (z <= 154 && v.speedKmh < 4 && !this.brakeStart)) this.fault = 'brake';
      else if (v.speedKmh < 4 && z <= 154 && Math.abs(x - 210) <= 3 && this.brakeStart > z) {
        this.braking = this.brakeStart - z;
        this.advance();
      }
      return;
    }
    if (Math.hypot(x - gate.x, z - gate.z) <= gate.radius) {
      if (gate.section === 'launch' && !this.acceleration) this.fault = 'slow';
      else this.advance();
    } else if (along > length + gate.radius) this.fault = 'miss';
  }
  private advance() {
    const next = gates[this.index + 1];
    if (!next || (this.subject !== 'all' && next.section !== this.section)) {
      this.complete();
      return;
    }
    if (next.section !== this.section) {
      this.retries = this.overspeed = 0;
      this.checkpointScore = this.score;
      this.checkpointTime = this.elapsed;
      this.checkpointSpeed = this.topSpeed;
    }
    this.index++;
  }
  private complete() {
    if (this.score < 60 && this.subject === 'all') this.fault = 'score';
    else this.done = true;
  }
}
