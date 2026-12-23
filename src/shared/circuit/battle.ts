import { sections, type Section } from './practice';
import type { CourseId } from './setup';

export interface BattleSetup {
  rule: 'classic' | 'breakaway';
  leader: 0 | 1;
  route: number;
  rival?: number;
}
export const defaultBattle: BattleSetup = { rule: 'classic', leader: 1, route: 0 };
export function battleRoutes(id: CourseId, map: { length: number; sectors: number[] }): Section[] {
  return [...sections(id, map).slice(-3), { name: 'Full', from: 0, to: map.length }];
}
export type Disqualification = 'reverse' | 'shortcut' | 'recovery' | 'retire';
export type Decision = Disqualification | 'pass' | 'breakaway' | 'both' | 'swap' | 'running';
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
  leader: number;
  round = 1;
  constructor(
    readonly setup: BattleSetup,
    readonly clearance: number,
  ) {
    this.leader = setup.leader;
  }
  get over() {
    return this.winner >= 0;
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
    this.started = this.armed = false;
    this.held = 0;
  }
  private award(slot: number, reason: Decision) {
    this.winner = slot;
    this.decision = reason;
  }
  concede(slot: number, reason: 'retire' | 'recovery') {
    if (!this.over) this.award(1 - slot, reason);
  }
  advance(tick: number, cars: readonly BattlePosition[], contact: boolean) {
    if (this.decision !== 'running') return;
    const a = cars[this.leader]!,
      b = cars[this.chaser]!;
    if (!this.started && b.distance < 0) return;
    this.started = true;
    if (a.fault && b.fault) return this.award(-1, 'both');
    if (a.fault) return this.award(this.chaser, a.fault);
    if (b.fault) return this.award(this.leader, b.fault);
    const gain = b.distance - a.distance;
    if (contact || !a.inside || !b.inside) {
      this.held = 0;
      this.armed = false;
    } else if (gain <= this.clearance) {
      this.held = 0;
      if (gain < -this.clearance) this.armed = true;
    } else if (this.armed && (b.finish < 0 || Math.ceil(b.finish) === tick)) {
      if (++this.held >= 120) return this.award(this.chaser, 'pass');
    } else this.held = 0;
    if (a.finish < 0) return;
    if (this.setup.rule === 'breakaway') {
      const separation = (b.finish < 0 ? tick : b.finish) - a.finish;
      if (separation >= 360) return this.award(this.leader, 'breakaway');
      if (b.finish < 0) return;
    }
    this.award(-1, 'swap');
  }
}
