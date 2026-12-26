import { CleanRun } from '../../shared/circuit/clean-run';
import type { HeadlessSimulation } from '../simulation';
import type { DrivingMode, VehiclePreset } from '../../shared/presets';
import type { RawInputFrame } from '../../shared/types';
import type { Track } from '../../shared/circuit/track';
import type { Section } from '../../shared/circuit/practice';
import { carId } from '../../shared/fleet';
import { battleCars } from '../../data/duel';
import { styles } from '../../shared/circuit/difficulty';
import { rivals } from '../../shared/circuit/rivals';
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
  readonly clean?: CleanRun;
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
    mountainOpponent?: VehiclePreset,
  ) {
    const start = battleGrid(track, route);
    const profile = setup.rival === undefined ? null : rivals[setup.rival]!;
    if (
      setup.rival !== undefined &&
      (!profile ||
        profile.id !== track.id ||
        profile.model !== carId(preset) ||
        profile.route !== setup.route ||
        setup.rule !== 'breakaway' ||
        mode !== 'Sport')
    )
      throw RangeError('Invalid rival event');
    const [player, opponent] =
      mountainOpponent && !track.closed
        ? ([
            { preset, mode },
            { preset: mountainOpponent, mode },
          ] as const)
        : battleCars(track.id, preset, mode, setup);
    if (player.preset !== preset) sim.loadPreset(player.preset, true);
    if (player.mode !== mode) sim.setDrivingMode(player.mode);
    this.field = new CircuitField(
      sim,
      track,
      [
        { ...player, start, speed: entrySpeed },
        {
          ...opponent,
          start,
          speed: entrySpeed,
          style: profile?.style ?? styles[setup.level ?? 'Pro'],
        },
      ],
      seed,
      setup.leader,
    );
    this.judge = new BattleJudge(setup, this.field.cars[0]!.duelClearance);
    if (route.from === 0 && route.to === track.length) this.clean = new CleanRun();
    this.progress = this.field.cars.map(
      (_, i) =>
        new GateProgress(
          track,
          route.from,
          route.to - route.from,
          1,
          i === 0 ? this.clean : undefined,
        ),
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
  get waiting() {
    return this.judge.racing && this.progress[0]!.finish >= 0 && this.progress[1]!.finish < 0;
  }
  // Run the unaltered 120 Hz world in short batches only once the player
  // has finished. Never consume the next round or simulate a second input.
  settle(steps: number) {
    if (!this.waiting) return false;
    const input = this.field.cars[0]!.driver.input;
    for (let i = 0; i < steps && this.waiting && this.judge.winner < 0; i++) this.step(input);
    if (this.judge.winner >= 0) this.judge.finishRunOut();
    return true;
  }
  withdraw(reason: 'retire' | 'recovery') {
    this.clean?.stop(reason, this.ticks);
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
    if (!judge.racing) {
      if (++this.delay >= 150) {
        judge.next();
        field.reset(judge.leader, false);
        this.begin();
      }
      return;
    }
    // Keep the finish clear while the other driver is still racing.
    if (!judge.started) field.roll(entrySpeed);
    else if (!field.track.closed && (progress[0]!.finish >= 0 || progress[1]!.finish >= 0))
      field.runOut(input, progress[0]!.finish >= 0 ? 0 : 1, this.route.to);
    else if (progress[0]!.finish >= 0) field.step(field.cars[0]!.driver.drive(field.cars, 0));
    else field.step(input);
    this.ticks++;
    const a = field.cars[0]!,
      b = field.cars[1]!;
    progress[0]!.tick(this.ticks, a);
    progress[1]!.tick(this.ticks, b);
    judge.advance(
      this.ticks,
      progress,
      !!a.contact.mask ||
        !!b.contact.mask ||
        a.state.lastImpulseNs > 0 ||
        b.state.lastImpulseNs > 0,
    );
    // A rival can be disqualified while the player is still on course.
    if (!judge.racing && this.clean?.active) this.clean.stop('retire', this.ticks);
  }
}
