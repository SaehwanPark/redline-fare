import type { HeadlessSimulation } from '../simulation';
import type { DrivingMode, VehiclePreset } from '../../shared/presets';
import type { RawInputFrame } from '../../shared/types';
import type { Track } from '../../shared/circuit/track';
import type { Section } from '../../shared/circuit/practice';
import { BattleJudge, type BattleSetup } from '../../shared/circuit/battle';
import { CircuitField, stationBefore } from './field';
import { GateProgress } from './progress';

const entrySpeed = 12;
export function battleGrid(track: Track, route: Section) {
  return stationBefore(track, track.length - route.from + 40);
}

export class Battle {
  readonly field: CircuitField;
  readonly judge: BattleJudge;
  readonly progress: GateProgress[];
  ticks = 0;
  private delay = 0;
  constructor(
    sim: HeadlessSimulation,
    track: Track,
    readonly route: Section,
    preset: VehiclePreset,
    mode: DrivingMode,
    setup: BattleSetup,
    seed: number,
  ) {
    const start = battleGrid(track, route);
    this.judge = new BattleJudge(setup, 2 * preset.halfLengthM);
    this.field = new CircuitField(
      sim,
      track,
      [0, 1].map(() => ({ preset, mode, start, speed: entrySpeed })),
      seed,
      this.judge.leader,
    );
    this.progress = this.field.cars.map(
      () => new GateProgress(track, route.from, route.to - route.from),
    );
    this.begin();
  }
  private begin() {
    this.ticks = this.delay = 0;
    for (let i = 0; i < 2; i++) this.progress[i]!.reset(this.field.cars[i]!.loc.s);
  }
  get over() {
    return this.judge.over;
  }
  get results() {
    return this.over;
  }
  withdraw(reason: 'retire' | 'recovery') {
    this.judge.concede(0, reason);
  }
  restart() {
    this.judge.reset();
    this.field.reset(this.judge.leader);
    this.begin();
  }
  step(input: Readonly<RawInputFrame>) {
    const { judge, field, progress } = this;
    if (judge.over) return;
    if (judge.decision !== 'running') {
      if (++this.delay >= 150) {
        judge.next();
        field.reset(judge.leader, false);
        this.begin();
      }
      return;
    }
    if (judge.started) field.step(input);
    else field.roll(entrySpeed);
    this.ticks++;
    const a = field.cars[0]!,
      b = field.cars[1]!;
    progress[0]!.tick(this.ticks, a);
    progress[1]!.tick(this.ticks, b);
    judge.advance(
      this.ticks,
      progress,
      !!a.contact.mask || a.state.lastImpulseNs > 0 || b.state.lastImpulseNs > 0,
    );
  }
}
