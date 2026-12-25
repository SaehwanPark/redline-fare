import type { DrivingMode } from '../presets';
import type { UpgradeLoadout } from '../upgrades';
import type { Difficulty } from './difficulty';
import type { Model } from './grid';
import { sections, type Section } from './practice';
import type { CourseId } from './setup';

export type Opponent =
  | { kind: 'oneMake' }
  | { kind: 'class' }
  | { kind: 'random'; seed: number }
  | { kind: 'open'; model: Model; mode: DrivingMode; parts: UpgradeLoadout };

export interface BattleSetup {
  rule: 'classic' | 'breakaway';
  leader: 0 | 1;
  route: number;
  rival?: number;
  level?: Difficulty;
  opponent?: Opponent;
}
export const defaultBattle: BattleSetup = {
  rule: 'classic',
  leader: 1,
  route: 0,
  level: 'Pro',
  opponent: { kind: 'oneMake' },
};
export function battleRoutes(id: CourseId, map: { length: number; sectors: number[] }): Section[] {
  return [...sections(id, map).slice(-3), { name: 'Full', from: 0, to: map.length }];
}
export type Disqualification = 'reverse' | 'shortcut' | 'recovery' | 'retire';
export type Decision = Disqualification | 'pass' | 'breakaway' | 'both' | 'swap' | 'running';
export type PassRejection = 'contact' | 'outside' | 'retaken' | 'overlap';
export interface BattlePosition {
  readonly distance: number;
  readonly finish: number;
  readonly inside: boolean;
  readonly fault: Disqualification | null;
}

// All distances are unwrapped from the start of this round. Only the chaser
// may earn a pass. After an invalid attempt both bodies must be clear again.
export class BattleJudge {
  decision: Decision = 'running';
  winner = -1;
  held = 0;
  started = false;
  private armed = false;
  private previousGain = 0;
  private firstAcross = false;
  private runOut = false;
  decidedAt = -1;
  private tick = 0;
  private lastAdvance = 0;
  waitingTicks = 0;
  validPass = false;
  rejection: PassRejection | null = null;
  contact = false;
  leader: number;
  round = 1;
  constructor(
    readonly setup: BattleSetup,
    readonly clearance: number,
  ) {
    this.leader = setup.leader;
  }
  get secondsToRetire() {
    return 30 - Math.floor(this.waitingTicks / 120);
  }
  get stalled() {
    return this.secondsToRetire <= 0;
  }
  get racing() {
    return this.decision === 'running' || this.runOut;
  }
  get over() {
    return this.winner >= 0 && !this.runOut;
  }
  get chaser() {
    return 1 - this.leader;
  }
  next() {
    if (this.decision === 'swap') {
      this.leader = this.chaser;
      this.round++;
    } else if (this.decision !== 'both') return;
    this.begin();
  }
  reset() {
    this.round = 1;
    this.leader = this.setup.leader;
    this.begin();
  }
  private begin() {
    this.decision = 'running';
    this.winner = -1;
    this.decidedAt = -1;
    this.tick = 0;
    this.runOut = false;
    this.started = this.armed = this.firstAcross = this.validPass = false;
    this.rejection = null;
    this.contact = false;
    this.previousGain = this.waitingTicks = this.lastAdvance = 0;
    this.held = 0;
  }
  private award(slot: number, reason: Decision) {
    this.decidedAt = this.tick;
    this.winner = slot;
    this.decision = reason;
  }
  finishRunOut() {
    this.runOut = false;
  }
  concede(slot: number, reason: 'retire' | 'recovery') {
    if (this.winner < 0) this.award(1 - slot, reason);
    this.runOut = false;
  }
  advance(tick: number, cars: readonly BattlePosition[], contact: boolean) {
    if (!this.racing) return;
    this.tick = tick;
    const a = cars[this.leader]!,
      b = cars[this.chaser]!;
    this.contact = contact;
    if (!this.started && b.distance < 0) return;
    this.started = true;
    if (this.runOut) {
      const slot = 1 - this.winner;
      const remaining = cars[slot]!;
      if (remaining.fault || remaining.finish >= 0) this.finishRunOut();
      else this.waitFor(slot, remaining.distance);
      return;
    }
    if (a.fault && b.fault) return this.award(-1, 'both');
    if (a.fault) return this.award(this.chaser, a.fault);
    if (b.fault) return this.award(this.leader, b.fault);
    if (!this.firstAcross) {
      const gain = b.distance - a.distance;
      const finish = b.finish >= 0 && (a.finish < 0 || b.finish < a.finish);
      // Sample the separation at the line, before the remainder of this
      // physics step can turn an overlapping sprint into a clean pass.
      const atLine = finish ? gain + (this.previousGain - gain) * (tick - b.finish) : gain;
      this.checkPass(atLine, !a.inside || !b.inside, finish);
      this.previousGain = gain;
      if (a.finish < 0 && b.finish < 0) return;
      this.firstAcross = true;
      this.lastAdvance = a.finish < 0 ? a.distance : b.distance;
      if (finish && this.validPass) {
        this.award(this.chaser, 'pass');
        this.runOut = a.finish < 0;
        return;
      }
      if (a.finish < 0 || b.finish < 0) return;
    }
    if (a.finish < 0 || b.finish < 0) {
      // The gap becomes irreversible at the boundary. When both cross in
      // this step, use the interpolated crossing below, never the frame time.
      if (a.finish >= 0 && this.setup.rule === 'breakaway' && tick - a.finish >= 360) {
        this.award(this.leader, 'breakaway');
        this.runOut = true;
        this.waitFor(this.chaser, b.distance);
        return;
      }
      // A slow finisher has no time limit. Only retire a stranded car
      // after the other finishes and it fails to advance half a metre.
      const slot = a.finish < 0 ? this.leader : this.chaser;
      this.waitFor(slot, cars[slot]!.distance);
      return;
    }
    if (this.setup.rule === 'breakaway' && b.finish - a.finish >= 360)
      return this.award(this.leader, 'breakaway');
    this.award(-1, 'swap');
  }
  private waitFor(slot: number, distance: number) {
    if (distance >= this.lastAdvance + 0.5) {
      this.lastAdvance = distance;
      this.waitingTicks = 0;
    } else {
      this.waitingTicks++;
      if (this.stalled) this.concede(slot, 'retire');
    }
  }
  private checkPass(gain: number, outside: boolean, finish: boolean) {
    // A later excursion still costs speed, but cannot undo an earned lead.
    // A contact or a loss of position must still be adjudicated.
    if (this.validPass && gain >= 0 && !this.contact) return;
    if (this.contact || outside) {
      this.rejection = this.contact ? 'contact' : 'outside';
      this.armed = this.validPass = false;
      this.held = 0;
      return;
    }
    if (gain < 0 && this.validPass) {
      this.validPass = false;
      this.rejection = 'retaken';
    }
    if (gain < -this.clearance) {
      this.armed = true;
      this.rejection = null;
    }
    if (finish && this.armed && gain <= this.clearance) this.rejection = 'overlap';
    if (!this.armed || gain <= this.clearance) {
      this.held = 0;
      return;
    }
    this.rejection = null;
    this.validPass = ++this.held >= 120 || finish;
  }
}
