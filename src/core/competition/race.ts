import { CleanRun } from '../../shared/circuit/clean-run';
import type { HeadlessSimulation } from '../simulation';
import type { DrivingMode, VehiclePreset } from '../../shared/presets';
import type { RawInputFrame } from '../../shared/types';
import type { Track } from '../../shared/circuit/track';
import { RaceBoard } from '../../shared/circuit/race';
import { CircuitField, stationBefore, type Entry } from './field';
import { GateProgress } from './progress';

export function oneMake(track: Track, preset: VehiclePreset, mode: DrivingMode): Entry[] {
  return [3, 0, 1, 2].map((i) => ({
    preset,
    mode,
    start: stationBefore(track, 22 + i * 13),
    lateral: i % 2 ? -1.35 : 1.35,
  }));
}

export class Race {
  readonly field: CircuitField;
  readonly board: RaceBoard;
  readonly clean = new CleanRun();
  readonly progress: GateProgress[];
  countdown = 360;
  ticks = 0;
  private stalled = 0;
  constructor(sim: HeadlessSimulation, track: Track, entries: Entry[], laps: number, seed: number) {
    this.progress = entries.map(
      (_, i) => new GateProgress(track, 0, track.length, laps, i === 0 ? this.clean : undefined),
    );
    this.board = new RaceBoard(this.progress, laps);
    this.field = new CircuitField(sim, track, entries, seed);
    this.place();
  }
  private place() {
    this.countdown = 360;
    this.ticks = this.stalled = 0;
    this.align();
  }
  private align() {
    for (let i = 0; i < this.progress.length; i++)
      this.progress[i]!.reset(this.field.cars[i]!.loc.s);
    this.board.update();
  }
  restart() {
    this.field.reset();
    this.place();
  }
  get over() {
    return this.board.pending === 0 || !!this.progress[0]!.fault;
  }
  get results() {
    return this.over || this.progress[0]!.finish >= 0;
  }
  get settling() {
    return this.results && this.board.pending > 0;
  }
  withdraw(reason: 'retire' | 'recovery') {
    const p = this.progress[0]!;
    if (p.finish < 0 && !p.fault) {
      p.fault = reason;
      this.clean.stop(reason, this.ticks);
    }
    this.board.update();
  }
  step(input: Readonly<RawInputFrame>) {
    if (this.over) return;
    if (this.countdown > 0) {
      const speed = this.field.entries[0]!.speed;
      if (speed) {
        this.field.roll(speed);
        this.align();
      }
      this.countdown--;
      return;
    }
    this.drive(input);
  }
  // Championship points require a complete result even when the player
  // retires. Step the same world between UI updates until the field finishes.
  settle(steps: number) {
    if (!this.results) throw Error('Player is still racing');
    const { field, progress, board } = this;
    if (progress[0]!.fault) field.sidelinePlayer();
    for (let i = 0; i < steps && board.pending; i++) {
      let before = 0;
      for (let j = 1; j < progress.length; j++) before += progress[j]!.gate;
      this.drive(field.cars[0]!.driver.input);
      for (let j = 1; j < progress.length; j++) before -= progress[j]!.gate;
      if (before !== 0) this.stalled = 0;
      else if (++this.stalled >= 120 * 120) {
        // A stranded field must not trap the player on the results screen.
        for (const car of progress) if (car.finish < 0 && !car.fault) car.fault = 'retire';
        board.update();
      }
    }
    return board.pending;
  }
  private drive(input: Readonly<RawInputFrame>) {
    const { field, progress } = this;
    const player = field.cars[0]!;
    // Once across the line, carry on under control to clear the finish.
    field.step(progress[0]!.finish >= 0 ? player.driver.drive(field.cars, 0) : input);
    this.ticks++;
    for (let i = 0; i < progress.length; i++) progress[i]!.tick(this.ticks, field.cars[i]!);
    this.board.update();
  }
}
