import type { CleanRun } from './shared/circuit/clean-run';
import { trophy, type TrophyPlace } from './shared/trophies';
import { trophies, type Receipt } from './trophy-store';

// Finish counters survive restarts. Creating the ID once per result also
// keeps retries independent of identical times in two different races.
export class DriveTrophy {
  refresh?: () => void;
  private seen = 0;
  private baseline = 0;
  private initialClean = 0;
  private restarting = false;
  private until = 0;
  earned = false;
  receipt: Receipt | 'saving' | null = null;
  constructor(
    readonly run: CleanRun | undefined,
    readonly place: TrophyPlace,
  ) {}
  get cleanFinishes() {
    return (this.run?.clean ?? 0) - this.initialClean;
  }
  restart() {
    this.initialClean = this.run?.clean ?? 0;
    this.baseline = this.seen;
    this.earned = false;
    this.restarting = true;
    this.receipt = null;
  }
  // A flying lap starts on the same tick as the previous finish. Keep the
  // receipt briefly, but let any new incident take precedence immediately.
  get status() {
    const { run } = this;
    if (!run) return null;
    if (this.restarting && !run.active) return 'ready';
    if (run.fault) return run.fault;
    if (this.seen > this.baseline && (!run.active || performance.now() < this.until))
      return run.lastFault ?? this.receipt;
    return run.active ? 'active' : 'ready';
  }
  capture() {
    const { run } = this;
    if (!run) return;
    if (run.active) this.restarting = false;
    if (this.seen === run.completed) return;
    const seq = (this.seen = run.completed);
    this.restarting = false;
    this.until = performance.now() + 5000;
    this.receipt = null;
    if (run.lastFault) return;
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    const id = Array.from(bytes, (n) => n.toString(16).padStart(2, '0')).join('');
    const result = trophy(this.place, [[id, Date.now(), run.lastSeconds]]);
    this.receipt = 'saving';
    void trophies.save(result, (receipt) => {
      if (seq <= this.baseline) return;
      if (receipt === 'first') this.earned = true;
      if (seq === this.seen) {
        this.receipt = receipt;
        this.until = performance.now() + 5000;
      }
      this.refresh?.();
    });
  }
}
