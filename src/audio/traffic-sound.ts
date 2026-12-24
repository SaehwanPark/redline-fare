import { clamp, yawFromQuat } from '../shared/math';
import type { NpcRenderBuffer } from '../shared/phase2-types';
import type { VehicleSnapshot } from '../shared/types';
import { loop, motorSample, roadNoise } from './drive-sound';
import { LOCAL_VOICES, NearbyTraffic } from './nearby-traffic';

export const TRAFFIC_VOICES = LOCAL_VOICES + 1;

export class TrafficSound {
  private readonly selection = new NearbyTraffic();
  private readonly voices;
  private readonly bed;

  constructor(ctx: AudioContext, out: AudioNode, circuit = false) {
    const motor = motorSample(ctx, 64, 0.62);
    this.voices = Array.from({ length: LOCAL_VOICES }, (_, i) => {
      const panner = ctx.createPanner();
      panner.panningModel = 'equalpower';
      panner.distanceModel = 'inverse';
      panner.refDistance = 4.5;
      panner.rolloffFactor = 1.5;
      panner.positionY.value = -0.79;
      panner.connect(out);
      return { ...loop(ctx, motor, panner, i * 0.279), panner };
    });
    if (circuit) return;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 714;
    filter.Q.value = 0.48;
    filter.connect(out);
    this.bed = loop(ctx, roadNoise(ctx, 2), filter);
  }

  update(v: Readonly<VehicleSnapshot>, now: number, cars?: Readonly<NpcRenderBuffer>) {
    const yaw = yawFromQuat(v.rotation);
    const sin = Math.sin(yaw),
      cos = Math.cos(yaw);
    this.selection.update(v.position.x, v.position.z, cars);
    this.bed?.level.setTargetAtTime(this.selection.crowd * 0.124, now, 0.32);
    for (let k = 0; k < this.voices.length; k++) {
      const voice = this.voices[k]!;
      const i = this.selection.indices[k]!;
      if (!cars || i < 0) {
        voice.level.setTargetAtTime(0, now, 0.064);
        continue;
      }
      const dx = cars.posX[i]! - v.position.x,
        dz = cars.posZ[i]! - v.position.z;
      const dist = Math.max(1, Math.hypot(dx, dz));
      // Position relative to the driver's right and rear, in metres.
      voice.panner.positionX.setTargetAtTime(dx * cos - dz * sin, now, 0.036);
      voice.panner.positionZ.setTargetAtTime(dx * sin + dz * cos, now, 0.036);
      const yawOther = cars.yawRad[i]!,
        speed = cars.speedMs[i]!;
      const closing =
        ((v.linearVelocity.x + speed * Math.sin(yawOther)) * dx +
          (v.linearVelocity.z + speed * Math.cos(yawOther)) * dz) /
        dist;
      const bus = cars.archetypeCode[i] === 1;
      const hz = cars.firingHz?.[i];
      const pitch =
        hz === undefined
          ? (bus ? 0.51 : 0.69) + speed * (bus ? 0.024 : 0.046)
          : clamp(hz / 64, 0.42, 5);
      voice.rate.setTargetAtTime(pitch * clamp(1 + closing / 343, 0.82, 1.23), now, 0.045);
      const fade = clamp((66 - dist) / 22, 0, 1);
      voice.level.setTargetAtTime((hz === 0 ? 0 : bus ? 0.168 : 0.119) * fade, now, 0.045);
    }
  }
}
