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
  const distance = (track.length - (metres % track.length)) % track.length;
  let i = track.points.length - 1;
  while (i > 0 && track.points[i]!.s > distance) i--;
  return i;
}

export class CircuitField {
  private readonly physics;
  private readonly inputs: Readonly<RawInputFrame>[];
  private readonly limited: RawInputFrame[];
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
      state: this.physics.snapshots[i]!,
      contact: this.physics.contacts[i]!,
      loc: new TrackPosition(track, start),
      distance: 0,
      driver: new CircuitDriver(track, seed + i, pace, style, spec),
    }));
    this.inputs = this.cars.map((c) => c.driver.input);
    this.limited = this.inputs.map((input) => ({ ...input }));
    this.reset(leader);
  }
  reset(leader = -1, resetClock = true) {
    if (this.cars[0]!.withdrawn) {
      this.physics.onGrid(0, true);
      this.cars[0]!.withdrawn = false;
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
    c.distance = c.loc.s - this.track.length;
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
  step(player: Readonly<RawInputFrame>, progress?: readonly { readonly slowing: boolean }[]) {
    this.inputs[0] = player;
    for (let i = 1; i < this.cars.length; i++)
      this.inputs[i] = this.cars[i]!.driver.drive(this.cars, i);
    // Use the same pedals for every entrant. Never edit the caller's
    // controls or the driver's stored input, including on the rejoin tick.
    if (progress)
      for (let i = 0; i < this.cars.length; i++) {
        if (!progress[i]!.slowing) continue;
        const excess = this.cars[i]!.state.speedMs - 10;
        if (excess <= -1) continue;
        const input = this.inputs[i]!;
        const out = Object.assign(this.limited[i]!, input);
        if (input.assists === undefined && out.assists !== undefined) delete out.assists;
        if (input.keyboardResponse === undefined && out.keyboardResponse !== undefined)
          delete out.keyboardResponse;
        out.throttle = Math.min(input.throttle, Math.max(0, -excess));
        out.brake = Math.max(input.brake, Math.min(0.85, excess * 0.25));
        this.inputs[i] = out;
      }
    this.advance(this.cars[0]!.withdrawn ? 0 : -1);
  }
  private advance(waiting = -1) {
    this.physics.step(this.inputs, waiting);
    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i]!,
        s = c.loc.s;
      c.loc.update(c.state.position);
      c.distance += gap(s, c.loc.s, this.track.length);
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
      audio.firingHz[i - 1] = (v.engineRpm * (v.track?.cylinders ?? 4)) / 120;
    }
  }
}
