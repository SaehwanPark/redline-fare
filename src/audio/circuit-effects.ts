import { clamp, clamp01, yawFromQuat } from '../shared/math';
import type { NpcRenderBuffer } from '../shared/phase2-types';
import { isSkidding } from '../shared/tire-feedback';
import type { VehicleSnapshot } from '../shared/types';
import { loop, scrubIntensity, skidIntensity } from './drive-sound';

export const CIRCUIT_EFFECT_VOICES = 4;

async function sample(ctx: BaseAudioContext, name: string, signal: AbortSignal) {
  const response = await fetch(new URL('audio/circuit-' + name + '.ogg', document.baseURI), {
    signal,
  });
  if (!response.ok) throw Error('Missing circuit effect');
  const data = await ctx.decodeAudioData(await response.arrayBuffer());
  if (signal.aborted) throw Error('Circuit closed');
  return data;
}

function positioned(ctx: BaseAudioContext, data: AudioBuffer, out: AudioNode) {
  const pan = ctx.createStereoPanner();
  pan.connect(out);
  return { ...loop(ctx, data, pan), pan: pan.pan };
}

// A unit impulse through the unnormalised sample plays it once. Keeping the
// source and response allocated avoids constructing a new node on each shift.
function shifter(ctx: BaseAudioContext, data: AudioBuffer, out: AudioNode) {
  const response = ctx.createConvolver();
  response.normalize = false;
  response.buffer = data;
  const trigger = ctx.createConstantSource();
  trigger.offset.value = 0;
  trigger.connect(response).connect(out);
  trigger.start();
  return trigger.offset;
}

export class CircuitEffects {
  private readonly abort = new AbortController();
  private gear?: AudioParam;
  private tyre?: ReturnType<typeof loop>;
  private kerb?: ReturnType<typeof positioned>;
  private wake?: ReturnType<typeof positioned>;
  readonly ready: Promise<void>;
  constructor(
    private readonly ctx: BaseAudioContext,
    road: AudioNode,
    traffic: AudioNode,
  ) {
    const signal = this.abort.signal;
    // A missing recording never delays play or disables the synthesised bed.
    this.ready = Promise.allSettled([
      sample(ctx, 'shift', signal).then((data) => {
        this.gear = shifter(ctx, data, road);
      }),
      sample(ctx, 'tyre', signal).then((data) => {
        this.tyre = loop(ctx, data, road);
      }),
      sample(ctx, 'kerb', signal).then((data) => {
        this.kerb = positioned(ctx, data, road);
      }),
      sample(ctx, 'wake', signal).then((data) => {
        this.wake = positioned(ctx, data, traffic);
      }),
    ]).then(() => {});
  }
  get hasTyre() {
    return !!this.tyre;
  }
  get voices() {
    return Number(!!this.gear) + Number(!!this.tyre) + Number(!!this.kerb) + Number(!!this.wake);
  }
  shift(up: boolean, now: number) {
    if (!this.gear) return false;
    // Keep both edges half a sample away from a quantisation boundary.
    // Rounding either edge independently can double or drop a shift.
    const rate = this.ctx.sampleRate;
    const start = Math.round((now + 0.004) * rate) - 0.5;
    this.gear.setValueAtTime(up ? 0.43 : 0.34, start / rate);
    this.gear.setValueAtTime(0, (start + 1) / rate);
    return true;
  }
  update(v: Readonly<VehicleSnapshot>, now: number, cars?: Readonly<NpcRenderBuffer>) {
    if (this.tyre) {
      const grip = v.maxGripUtilization;
      const skid = isSkidding(v.tireCue);
      const amount = skid
        ? 0.35 * skidIntensity(Math.max(1.06, grip))
        : v.tireCue === 'scrub'
          ? 0.135 * scrubIntensity(grip)
          : 0;
      this.tyre.level.setTargetAtTime(v.groundedWheels ? amount : 0, now, 0.026);
      this.tyre.rate.setTargetAtTime(
        clamp(0.59 + v.speedMs * 0.0048 + (skid ? 0.14 : 0), 0.63, 1.18),
        now,
        0.046,
      );
    }
    if (this.kerb) {
      let side = 0,
        wheels = 0;
      for (let i = 0; i < 4; i++) {
        const w = v.wheels[i]!;
        if (!w.grounded || w.surface !== 'kerb') continue;
        wheels++;
        side += i % 2 ? 1 : -1;
      }
      this.kerb.level.setTargetAtTime(
        Math.min(0.62, 0.3 * wheels) * clamp01(v.speedMs / 15),
        now,
        wheels ? 0.009 : 0.034,
      );
      this.kerb.rate.setTargetAtTime(clamp(v.speedMs / 27, 0.52, 2.55), now, 0.025);
      this.kerb.pan.setTargetAtTime(0.42 * side, now, 0.015);
    }
    if (this.wake) {
      const yaw = yawFromQuat(v.rotation),
        sin = Math.sin(yaw),
        cos = Math.cos(yaw);
      let level = 0,
        pan = 0,
        rate = 1;
      if (cars)
        for (let i = 0; i < cars.count; i++) {
          const x = cars.posX[i]! - v.position.x,
            z = cars.posZ[i]! - v.position.z;
          const lateral = x * cos - z * sin,
            behind = x * sin + z * cos;
          const other = cars.speedMs[i]!;
          const relative = other * Math.cos(cars.yawRad[i]! - yaw) - v.forwardSpeedMs;
          const speed = clamp01((other + v.speedMs - 9) / 43);
          const proximity = clamp01(1 - Math.hypot(behind / 15, lateral / 8));
          const drive = speed * proximity * (0.19 + 0.79 * clamp01(Math.abs(relative) / 11));
          if (drive <= level) continue;
          level = drive;
          pan = clamp(lateral / 4, -0.94, 0.94);
          rate = clamp(0.75 + speed * 0.27 + (relative * behind) / 480, 0.58, 1.42);
        }
      this.wake.level.setTargetAtTime(level, now, 0.035);
      this.wake.rate.setTargetAtTime(rate, now, 0.035);
      this.wake.pan.setTargetAtTime(pan, now, 0.028);
    }
  }
  silence(now: number) {
    this.gear?.cancelScheduledValues(now);
    this.gear?.setValueAtTime(0, now);
    this.kerb?.level.setTargetAtTime(0, now, 0.015);
    this.tyre?.level.setTargetAtTime(0, now, 0.015);
    this.wake?.level.setTargetAtTime(0, now, 0.015);
  }
  dispose() {
    this.abort.abort();
  }
}
