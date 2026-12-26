import type { CleanRun } from './shared/circuit/clean-run';
import { trophy, type TrophyPlace } from './shared/trophies';
import { trophies, type Receipt } from './trophy-store';

// Finish counters survive restarts. Creating the ID once per result also
// keeps retries independent of identical times in two different races.
export class DriveTrophy {
  refresh?: () => void;
  private seen = 0;
  receipt: Receipt | 'saving' | null = null;
  constructor(
    readonly run: CleanRun | undefined,
    readonly place: TrophyPlace,
  ) {}
  capture() {
    const { run } = this;
    if (!run || this.seen === run.clean) return;
    const seq = (this.seen = run.clean);
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    const id = Array.from(bytes, (n) => n.toString(16).padStart(2, '0')).join('');
    const result = trophy(this.place, [[id, Date.now(), run.lastSeconds]]);
    this.receipt = 'saving';
    void trophies.save(result, (receipt) => {
      if (seq === this.seen) {
        this.receipt = receipt;
        this.refresh?.();
      }
    });
  }
}
