import { DepartureLog } from './departure';
import type { DriverStyle } from '../../shared/circuit/difficulty';
import type { HeadlessSimulation } from '../simulation';
import type { DrivingMode, VehiclePreset } from '../../shared/presets';
import { createNpcRenderBuffer } from '../../shared/phase2-types';
import type { RawInputFrame } from '../../shared/types';
import { TrackPosition, type Track } from '../../shared/circuit/track';
import { yawFromQuat } from '../../shared/math';
import { CircuitDriver, gap } from './driver';

export interface Entry {
  preset: VehiclePreset;
  mode: DrivingMode;
  start: number;
  lateral?: number;
  speed?: number;
  yaw?: number;
  pace?: number;
  style?: DriverStyle;
}

export function stationBefore(track: Track, metres: number) {
  const distance = track.closed
    ? (track.length - (metres % track.length)) % track.length
    : track.length - metres;
  let i = track.points.length - 1;
  while (i > 0 && track.points[i]!.s > distance) i--;
  return i;
}

export class CircuitField {
  private readonly physics;
  private readonly inputs: Readonly<RawInputFrame>[];

  readonly cars;
  readonly sound;
  constructor(
    readonly sim: HeadlessSimulation,
    readonly track: Track,
    readonly entries: Entry[],
    readonly seed: number,
    leader = -1,
  ) {
    this.physics = sim.createCircuitField(entries);
    this.sound = {
      ...createNpcRenderBuffer(entries.length - 1),
      firingHz: new Float32Array(entries.length - 1),
    };
    this.sound.count = entries.length - 1;
    const duelClearance =
      leader < 0 ? 0 : entries[0]!.preset.halfLengthM + entries[1]!.preset.halfLengthM;
    this.cars = entries.map(({ preset: spec, start, pace, style }, i) => ({
      spec,
      duelClearance,
      withdrawn: false,
      departures: track.closed ? null : new DepartureLog(),
      state: this.physics.snapshots[i]!,
      contact: this.physics.contacts[i]!,
      loc: new TrackPosition(track, start),
      distance: 0,
      driver: new CircuitDriver(track, seed + i, pace, style, spec),
    }));
    this.inputs = this.cars.map((c) => c.driver.input);

    this.reset(leader);
  }
  reset(leader = -1, resetClock = true) {
    for (let i = 0; i < this.cars.length; i++) {
      if (!this.cars[i]!.withdrawn) continue;
      this.physics.onGrid(i, true);
      this.cars[i]!.withdrawn = false;
    }
    const waiting = leader < 0 ? -1 : 1 - leader;
    if (waiting >= 0) this.physics.onGrid(waiting, false);
    if (resetClock) this.sim.loop.reset();
    this.sim.eventBus.clearHistory();
    for (let i = 0; i < this.cars.length; i++) if (i !== waiting) this.stage(i);
    if (waiting >= 0) {
      const speed = this.entries[leader]!.speed!;
      for (let i = 0; i < 120; i++) this.roll(speed, waiting);
      this.physics.onGrid(waiting, true);
      this.stage(waiting, true);
    }
    this.refresh();
  }
  private stage(i: number, chaser = false) {
    const c = this.cars[i]!,
      e = this.entries[i]!;
    this.physics.stage(i, e.start, e.lateral ?? 0, e.speed ?? 0, e.yaw);
    c.loc.update(c.state.position, e.start);
    c.distance = this.track.closed ? c.loc.s - this.track.length : c.loc.s;
    c.departures?.reset();
    c.driver.reset(chaser);
  }
  roll(speed: number, waiting = -1) {
    for (let i = 0; i < this.cars.length; i++) {
      if (i === waiting) continue;
      const c = this.cars[i]!;
      this.inputs[i] = c.driver.roll(c, speed);
    }
    this.advance(waiting);
  }
  sidelinePlayer() {
    if (this.cars[0]!.withdrawn) return;
    this.physics.onGrid(0, false);
    this.cars[0]!.withdrawn = true;
  }
  // On an open course there is no next lap. Clear the timing line,
  // brake on the run-out, then freeze the finished car off the grid.
  runOut(player: Readonly<RawInputFrame>, first: number, finish: number) {
    const car = this.cars[first]!,
      other = 1 - first;
    if (!car.withdrawn) {
      if (car.state.speedMs < 0.6 || car.loc.index >= this.track.points.length - 3) {
        this.physics.onGrid(first, false);
        car.withdrawn = true;
      } else {
        this.inputs[first] = car.driver.roll(car, car.loc.s < finish + 6 ? 10 : 0);
      }
    }
    this.inputs[other] = other === 0 ? player : this.cars[other]!.driver.drive(this.cars, other);
    this.advance(car.withdrawn ? first : -1);
  }
  step(player: Readonly<RawInputFrame>) {
    this.inputs[0] = player;
    for (let i = 1; i < this.cars.length; i++)
      this.inputs[i] = this.cars[i]!.driver.drive(this.cars, i);
    this.advance(this.cars[0]!.withdrawn ? 0 : -1);
  }
  private advance(waiting = -1) {
    const a = this.cars[0]!,
      b = this.cars[1];
    if (b && waiting === -1) {
      a.departures?.prepare(a, b);
      b.departures?.prepare(b, a);
    }
    this.physics.step(this.inputs, waiting);
    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i]!,
        s = c.loc.s;
      c.loc.update(c.state.position);
      if (this.track.closed) c.distance += gap(s, c.loc.s, this.track.length);
      else {
        c.distance = c.loc.s;
        if (b && waiting === -1) c.departures?.update(c, !!c.contact.mask);
      }
    }
    this.refresh();
  }
  private refresh() {
    const audio = this.sound;
    for (let i = 1; i < this.cars.length; i++) {
      const v = this.cars[i]!.state;
      audio.id[i - 1] = i;
      audio.posX[i - 1] = v.position.x;
      audio.posY[i - 1] = v.position.y;
      audio.posZ[i - 1] = v.position.z;
      audio.yawRad[i - 1] = yawFromQuat(v.rotation);
      audio.speedMs[i - 1] = v.speedMs;
      audio.firingHz[i - 1] =
        (v.engineRpm * (v.mountain?.cylinders ?? v.track?.cylinders ?? 4)) / 120;
    }
  }
}
