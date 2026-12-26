import { FIXED_DT } from '../types';
import type { ImpactSample } from '../types';

// Match the game's contact filters. Use the peak per collider pair in one
// physics step, before sound and damage suppress repeated contacts.
export const cleanLimits = { vehicle: 140, wall: 220, fixture: 220, cone: 15 } as const;
export type CleanFault =
  keyof typeof cleanLimits | 'outside' | 'reverse' | 'shortcut' | 'retire' | 'recovery' | 'reset';

export function contactFault(h: Readonly<ImpactSample>): CleanFault | null {
  if (h.vehicle >= cleanLimits.vehicle) return 'vehicle';
  if (h.wall >= cleanLimits.wall) return 'wall';
  if (h.fixture >= cleanLimits.fixture) return 'fixture';
  if (h.cone >= cleanLimits.cone) return 'cone';
  return null;
}

// One observer per player, fed by the official start, gates and finish.
// It neither drives the car nor changes a lap, standings or a battle verdict.
export class CleanRun {
  private start = -1;
  private outside = 0;
  private tick = 0;
  fault: CleanFault | null = null;
  failedAt = -1;
  completed = 0;
  clean = 0;
  lastFault: CleanFault | null = null;
  lastFailedAt = -1;
  lastFinish = -1;
  lastSeconds = 0;

  get active() {
    return this.start >= 0;
  }
  begin(crossing: number) {
    this.start = crossing;
    this.outside = 0;
    this.fault = null;
    this.failedAt = -1;
  }
  reject(tick: number, reason: CleanFault) {
    if (!this.active || this.fault) return;
    this.fault = reason;
    this.failedAt = tick;
  }
  sample(tick: number, inside: boolean, impacts?: Readonly<ImpactSample>) {
    if (!this.active) return;
    this.tick = tick;
    const contact = impacts && contactFault(impacts);
    if (contact) this.reject(tick, contact);
    this.outside = inside ? 0 : this.outside + 1;
    if (this.outside >= 120) this.reject(tick, 'outside');
  }
  stop(reason: CleanFault, tick = this.tick) {
    this.reject(tick, reason);
    this.start = -1;
  }
  finish(tick: number, crossing: number) {
    if (!this.active) return;
    if (!Number.isFinite(crossing) || crossing <= this.start) return this.stop('shortcut', tick);
    this.completed++;
    this.lastFinish = tick;
    this.lastSeconds = (crossing - this.start) * FIXED_DT;
    this.lastFault = this.fault;
    this.lastFailedAt = this.failedAt;
    if (!this.fault) this.clean++;
    this.start = -1;
  }
}
