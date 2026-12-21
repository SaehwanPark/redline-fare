import { GhostRecorder, type GhostLap, type GhostPlayback } from './shared/circuit/ghost';
import type { LapClock } from './shared/circuit/timing';
import type { VehicleSnapshot } from './shared/types';
import { readLap } from './circuit-store';
import { loadGhost, saveGhost } from './ghost-store';

export class CircuitReplay implements GhostPlayback {
  private readonly recorder = new GhostRecorder();
  private best: GhostLap | null = null;
  private active = false;
  elapsed = -1;
  unsaved = false;
  constructor(
    private readonly key: string,
    public enabled: boolean,
    prior: number | undefined,
  ) {
    if (prior !== undefined)
      void loadGhost(key, prior).then((lap) => {
        if (!this.best) this.best = lap;
      });
  }
  get lap() {
    return this.enabled && this.active ? this.best : null;
  }
  get available() {
    return this.best !== null;
  }
  reset() {
    this.active = false;
    this.elapsed = -1;
    this.recorder.reset();
  }
  tick(v: Readonly<VehicleSnapshot>, c: Readonly<LapClock>) {
    const lap = this.recorder.tick(v, c);
    this.active = c.lap > 0 && !c.fault;
    this.elapsed = c.elapsed;
    if (c.lastTick !== v.tick || !c.personal) return;
    this.best = lap;
    this.unsaved = !lap;
    if (!lap) return;
    // A faster record in another tab must retain its own replay.
    if (readLap(this.key, c.track.length)?.time !== lap.time) {
      this.unsaved = true;
      return;
    }
    void saveGhost(this.key, lap).then((ok) => {
      if (this.best === lap) this.unsaved = !ok;
    });
  }
}
