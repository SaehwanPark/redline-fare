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
  readonly cars;
  readonly sound;
  constructor(
    readonly sim: HeadlessSimulation,
    readonly track: Track,
    readonly entries: Entry[],
    readonly seed: number,
  ) {
    this.physics = sim.createCircuitField(entries);
    this.sound = createNpcRenderBuffer(entries.length - 1);
    this.sound.count = entries.length - 1;
    this.cars = entries.map(({ preset: spec, start, pace }, i) => ({
      spec,
      state: this.physics.snapshots[i]!,
      contact: this.physics.contacts[i]!,
      loc: new TrackPosition(track, start),
      distance: 0,
      driver: new CircuitDriver(track, seed + i, pace),
    }));
    this.inputs = this.cars.map((c) => c.driver.input);
    this.reset();
  }
  reset() {
    this.sim.loop.reset();
    this.sim.eventBus.clearHistory();
    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i]!,
        e = this.entries[i]!;
      this.physics.stage(i, e.start, e.lateral ?? 0, e.speed ?? 0, e.yaw);
      c.loc.update(c.state.position, e.start);
      c.distance = c.loc.s - this.track.length;
      c.driver.reset();
    }
    this.refresh();
  }
  step(player: Readonly<RawInputFrame>) {
    this.inputs[0] = player;
    for (let i = 1; i < this.cars.length; i++)
      this.inputs[i] = this.cars[i]!.driver.drive(this.cars, i);
    this.physics.step(this.inputs);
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
    }
  }
}
