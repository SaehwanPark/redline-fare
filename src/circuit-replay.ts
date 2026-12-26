import { GhostRecorder, type GhostLap, type GhostPlayback } from './shared/circuit/ghost';
import type { GhostChoice } from './shared/circuit/challenge';
import { verifiedReference, type ReferenceLap } from './data/circuit-references';
import type { LapClock } from './shared/circuit/timing';
import type { VehicleSnapshot } from './shared/types';
import { readLap, boundRecord } from './circuit-store';
import { loadGhost, saveGhost, saveBoundBest } from './ghost-store';

export class CircuitReplay implements GhostPlayback {
  private readonly recorder = new GhostRecorder();
  private best: GhostLap | null = null;
  private ai: GhostLap | null = null;
  private pending: AbortController | null = null;
  private active = false;
  private usingAI = false;
  private reading = false;
  enabled = false;
  elapsed = -1;
  unsaved = false;
  onStored?: () => void;
  backedUp: boolean | null = null;
  failed = false;
  constructor(
    private readonly key: string,
    choice: GhostChoice,
    prior: number | undefined,
    private readonly reference?: ReferenceLap,
    restored?: GhostLap | null,
  ) {
    if (restored !== undefined) {
      this.best = restored?.time === prior ? restored : null;
    } else if (prior !== undefined) {
      this.reading = true;
      void loadGhost(key, prior).then((lap) => {
        if (this.reading) this.best = lap;
        this.reading = false;
      });
    }
    this.select(choice);
  }
  get lap() {
    return this.enabled && this.active ? (this.usingAI ? this.ai : this.best) : null;
  }
  get loadingPersonal() {
    return !this.usingAI && this.reading;
  }
  get available() {
    return (this.usingAI ? this.ai : this.best) !== null;
  }
  select(choice: GhostChoice) {
    this.enabled = choice !== 'off';
    this.usingAI = choice === 'ai';
    this.failed = false;
    if (!this.usingAI) {
      this.cancel();
    } else if (!this.reference) {
      this.failed = true;
    } else if (!this.ai && !this.pending) {
      const controller = new AbortController();
      this.pending = controller;
      void this.load(this.reference, controller);
    }
  }
  private async load(ref: ReferenceLap, controller: AbortController) {
    try {
      const response = await fetch('./circuits/ghosts/' + ref.file, {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
        cache: 'no-cache',
      });
      if (!response.ok) throw new Error('Reference unavailable');
      const lap = await verifiedReference(ref, await response.arrayBuffer());
      if (this.pending === controller) this.ai = lap;
    } catch {
      // A lost reference must never stop timing, recording or personal playback.
    } finally {
      if (this.pending === controller) {
        this.pending = null;
        this.failed = !this.ai;
      }
    }
  }
  cancel() {
    this.pending?.abort();
    this.pending = null;
  }
  reset() {
    this.active = false;
    this.elapsed = -1;
    this.recorder.reset();
  }
  tick(v: Readonly<VehicleSnapshot>, c: Readonly<LapClock>) {
    const lap = this.recorder.tick(v, c);
    this.active = c.lap > 0 && !c.fault && !c.finished;
    this.elapsed = c.elapsed;
    if (c.lastTick !== v.tick || !c.personal || !c.best) return;
    this.reading = false;
    this.best = lap;
    this.unsaved = !lap;
    this.backedUp = null;
    const local = readLap(this.key, c.track.length);
    // A faster record in another tab must retain its own replay. With a
    // full localStorage, a Legends backup can still carry the faster lap.
    if (local && local.time < c.best.time) {
      this.unsaved = true;
      return;
    }
    if (boundRecord(this.key)) {
      void saveBoundBest(this.key, c.track.length, c.best, lap).then((ok) => {
        if (this.best !== lap) return;
        this.backedUp = ok;
        this.unsaved = !ok || !lap;
        this.onStored?.();
      });
    } else if (lap && local?.time === lap.time) {
      void saveGhost(this.key, lap).then((ok) => {
        if (this.best === lap) this.unsaved = !ok;
      });
    } else this.unsaved = true;
  }
}
