import type { Legend } from '../shared/circuit/legends';
import { isSkidding } from '../shared/tire-feedback';
import { clamp, clamp01 } from '../shared/math';
import { SURFACES } from '../shared/surfaces';
import type { VehicleSnapshot } from '../shared/types';

const tau = 2 * Math.PI;
const sampleRate = 24000;
const cylinders = [32, 88, 156, 224] as const;
const v4Bands = [92, 184] as const;
const hybridBands = [144, 240] as const;
export const DRIVE_VOICES = cylinders.length + 3;

/** One second of integral firing cycles at each reference RPM. Small
 * differences between successive firings break up the steady oscillator tone. */
export function motorSample(ctx: BaseAudioContext, hz: number, brightness: number) {
  const buffer = ctx.createBuffer(1, sampleRate, sampleRate);
  const wave = buffer.getChannelData(0);
  let noise = 217;
  for (let i = 0; i < wave.length; i++) {
    const t = (i / sampleRate) * tau;
    const phase = t * hz + 0.104 * Math.sin(t * 5) + 0.061 * Math.sin(t * 7);
    const pulse =
      0.666 * Math.sin(phase) + 0.368 * Math.sin(2 * phase + 0.38) + 0.24 * Math.cos(3 * phase);
    const rasp =
      0.17 * Math.sin(phase * 5) + 0.11 * Math.cos(phase * 7) + 0.065 * Math.sin(phase * 9);
    noise = (Math.imul(noise, 1664525) + 1013904223) >>> 0;
    const pressure = 0.82 + 0.1 * Math.sin(phase * 0.25) + 0.08 * Math.sin(phase * 0.5);
    wave[i] =
      Math.tanh((pulse + brightness * rasp) * pressure * 1.39) +
      (noise / 4294967296 - 0.5) * (0.046 + 0.069 * brightness);
  }
  return buffer;
}

export function roadNoise(ctx: BaseAudioContext, channels = 1) {
  const buffer = ctx.createBuffer(channels, sampleRate * 3, sampleRate);
  let noise = 483191;
  for (let c = 0; c < channels; c++) {
    const channel = buffer.getChannelData(c);
    for (let i = 0; i < channel.length; i++) {
      noise = (Math.imul(noise, 1664525) + 1013904223) >>> 0;
      channel[i] = noise / 2147483648 - 1;
    }
  }
  return buffer;
}

export function loop(ctx: BaseAudioContext, buffer: AudioBuffer, out: AudioNode, offset = 0) {
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  source.connect(gain).connect(out);
  source.start(0, offset);
  return { level: gain.gain, rate: source.playbackRate };
}

function roadBand(
  ctx: BaseAudioContext,
  buffer: AudioBuffer,
  out: AudioNode,
  q: number,
  offset: number,
) {
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = q;
  filter.connect(out);
  return { ...loop(ctx, buffer, filter, offset), frequency: filter.frequency };
}

export function scrubIntensity(grip: number) {
  return clamp01((grip - 0.75) / 0.2) * (1 - 0.84 * clamp01((grip - 0.95) / 0.23));
}
export function skidIntensity(grip: number) {
  return clamp01((grip - 0.95) / 0.22);
}

// Integer rotor orders keep the loop seam continuous. The inverter's
// braking whistle and air flow have their own envelopes, independent of
// wheel scrub and of the two drive harmonics. No cylinder voices on an EV.
function rotor(ctx: BaseAudioContext, out: AudioNode, order: number) {
  const buffer = ctx.createBuffer(1, sampleRate, sampleRate);
  const wave = buffer.getChannelData(0);
  for (let i = 0; i < sampleRate; i++) {
    const t = (tau * i) / sampleRate;
    const phase = t * order * 105 + 0.068 * Math.sin(t * 11);
    wave[i] =
      0.78 * Math.sin(phase) + 0.14 * Math.sin(2 * phase + 0.47) + 0.08 * Math.cos(phase - t * 26);
  }
  return loop(ctx, buffer, out);
}
export class DriveSound {
  private readonly bands;
  private readonly motor;
  private readonly hybrid;
  private readonly cutoff;
  private readonly electric;
  private readonly scrub;
  private readonly skid;
  private readonly rumble;
  private readonly pan;
  private phase = 0;
  private time = 0;

  constructor(ctx: BaseAudioContext, drive: AudioNode, road: AudioNode, model?: Legend) {
    const motorFilter = ctx.createBiquadFilter();
    motorFilter.type = 'lowpass';
    motorFilter.frequency.value = 380;
    motorFilter.Q.value = 0.61;
    motorFilter.connect(drive);
    this.cutoff = motorFilter.frequency;
    this.bands = model === 'one' ? hybridBands : model === 'evo' ? v4Bands : cylinders;
    if (model === 'one' || model === 'evo')
      this.hybrid = {
        axle: rotor(ctx, drive, model === 'evo' ? 4 : 2),
        turbo: rotor(ctx, drive, 8),
      };
    this.motor =
      model === 'idr'
        ? []
        : this.bands.map((hz, i) =>
            loop(
              ctx,
              motorSample(ctx, hz, this.hybrid ? 0.65 + i * 0.69 : 0.26 + i * 0.35),
              motorFilter,
              i * 0.171,
            ),
          );
    const noise = roadNoise(ctx);
    if (model === 'idr')
      this.electric = {
        field: rotor(ctx, drive, 4),
        inverter: rotor(ctx, drive, 8),
        recovery: rotor(ctx, drive, 6),
        wind: roadBand(ctx, noise, road, 0.67, 0.778),
      };
    this.scrub = roadBand(ctx, noise, road, 1.2, 0);
    this.skid = roadBand(ctx, noise, road, 11.6, 1.21);
    this.pan = ctx.createStereoPanner();
    this.pan.connect(road);
    this.rumble = roadBand(ctx, noise, this.pan, 1.31, 1.83);
  }
  update(v: Readonly<VehicleSnapshot>, now: number, sampledTyre = false) {
    const e = v.track?.electric;
    if (e && this.electric) {
      const { field, inverter, recovery, wind } = this.electric;
      const rate = clamp(e.motorRpm / 6300, 0.025, 3.5);
      const motion = clamp01((v.speedMs - 0.32) / 4);
      const load = clamp01(e.motorKW / 500);
      field.rate.setTargetAtTime(rate, now, 0.025);
      inverter.rate.setTargetAtTime(rate, now, 0.025);
      recovery.rate.setTargetAtTime(rate, now, 0.025);
      field.level.setTargetAtTime(motion * (0.034 + 0.104 * load), now, 0.027);
      inverter.level.setTargetAtTime(motion * (0.014 + 0.038 * load), now, 0.03);
      recovery.level.setTargetAtTime(0.113 * clamp01(e.regenKW / 270), now, 0.018);
      wind.frequency.setTargetAtTime(360 + v.speedMs * 15, now, 0.05);
      wind.level.setTargetAtTime(
        0.245 * clamp01(v.speedMs / 75) ** 2 * (1 - 0.12 * e.opening),
        now,
        0.04,
      );
    }
    const rpm = clamp01((v.engineRpm - 750) / Math.max(v.maxRpm - 750, 1));
    const h = v.track?.hybrid;
    const sprint = v.track?.cylinders === 4;
    const load = h
      ? clamp01((h.engineKW + h.crankKW) / (sprint ? 529.56 : 542))
      : clamp01(v.engineLoad);
    const firing = Math.max(
      28,
      (v.engineRpm * (v.mountain?.cylinders ?? v.track?.cylinders ?? 4)) / 120,
    );
    const boost = v.track?.boost ?? 0;
    if (h && e && this.hybrid) {
      // The axle order follows the front motors through gear changes.
      // The turbine is an estimate from spool and energy flow, not wheel speed.
      const { axle, turbo } = this.hybrid;
      const motion = clamp01((v.speedMs - 0.25) / 3);
      axle.rate.setTargetAtTime(clamp(e.motorRpm / 6300, 0.025, 8), now, 0.025);
      axle.level.setTargetAtTime(
        motion *
          (sprint
            ? 0.13 * Math.sqrt(clamp01(h.frontKW / 323.62)) + 0.093 * clamp01(e.regenKW / 360)
            : 0.098 * clamp01(h.frontKW / 240) + 0.082 * clamp01(e.regenKW / 200)),
        now,
        0.024,
      );
      turbo.rate.setTargetAtTime(sprint ? 0.52 + 1.88 * boost : 0.42 + 1.63 * boost, now, 0.023);
      turbo.level.setTargetAtTime(
        sprint
          ? 0.026 * boost + 0.022 * clamp01(h.generatorKW / 50)
          : 0.021 * boost +
              0.031 * clamp01(h.compressorKW / 32) +
              0.014 * clamp01(h.generatorKW / 90),
        now,
        0.022,
      );
    }
    // Rebalance the existing engine layers. Keep the four-stroke firing rate.
    const flat = v.mountain?.engine === 'boxer4';
    const band = rpm * (this.bands.length - 1) * (flat ? 0.77 : 1);
    for (let i = 0; i < this.motor.length; i++) {
      const part = this.motor[i]!;
      const w = Math.cos((Math.min(1, Math.abs(band - i)) * Math.PI) / 2);
      part.rate.setTargetAtTime(clamp(firing / this.bands[i]!, 0.31, 3.4), now, 0.025);
      part.level.setTargetAtTime((0.152 + load * 0.119 + boost * 0.032) * w, now, 0.032);
    }
    this.cutoff.setTargetAtTime(
      (276 + rpm * 1250 + load * 1610 + boost * 1200) *
        (flat ? 0.78 : v.mountain?.engine === 'v6' ? 0.91 : 1),
      now,
      0.04,
    );
    const surface = SURFACES[v.dominantSurface];
    const speed = v.groundedWheels > 0 ? clamp01(v.speedMs / 6) : 0;
    const grip = v.maxGripUtilization;
    this.scrub.frequency.setTargetAtTime(420 + surface.skidPitchScale * 245, now, 0.032);
    this.scrub.level.setTargetAtTime(
      v.tireCue === 'scrub'
        ? (sampledTyre ? 0.36 : 0.64) * speed * scrubIntensity(Math.min(0.95, Math.max(0.77, grip)))
        : 0,
      now,
      0.027,
    );
    const squeal =
      (1220 + Math.min(530, v.speedMs * 14) + Math.sin(now * 39) * 42) * surface.skidPitchScale;
    this.skid.frequency.setTargetAtTime(clamp(squeal, 600, 2900), now, 0.025);
    this.skid.level.setTargetAtTime(
      isSkidding(v.tireCue)
        ? (sampledTyre ? 0.54 : 0.88) * speed * skidIntensity(Math.max(1.05, grip))
        : 0,
      now,
      0.021,
    );
    const rumble = surface.rumbleGain * clamp01(v.speedMs / 18) * speed;
    // Bias the existing road voice towards the wheels actually touching the verge.
    const tag = v.dominantSurface;
    const kerb = tag === 'kerb',
      concrete = tag === 'concrete',
      grass = tag === 'grass';
    let side = 0;
    if (kerb || grass || concrete) {
      for (let i = 0; i < 4; i++) {
        const wheel = v.wheels[i]!;
        if (wheel.grounded && wheel.surface === tag) side += i % 2 ? 1 : -1;
      }
    }
    this.pan.pan.setTargetAtTime(side * 0.33, now, 0.028);
    const elapsed = v.simTimeSec - this.time;
    this.time = v.simTimeSec;
    if (elapsed < 0 || elapsed > 0.25) this.phase = 0;
    else this.phase = (this.phase + elapsed * v.speedMs) % 900;
    const pulse = kerb
      ? 0.8 + 0.36 * Math.cos((this.phase * tau) / 1.55)
      : concrete
        ? 0.7 + 0.46 * Math.max(0, Math.cos((this.phase * tau) / 2.25)) ** 4
        : 1;
    const base = kerb ? 145 : grass ? 463 : concrete ? 78 : tag === 'trolley_rail' ? 261 : 96;
    this.rumble.frequency.setTargetAtTime(
      base + v.speedMs * (grass ? 10 : concrete ? 2.2 : 4),
      now,
      0.037,
    );
    this.rumble.level.setTargetAtTime(
      (grass ? 0.34 : 0.55) * rumble * pulse,
      now,
      kerb || concrete ? 0.009 : 0.034,
    );
  }
}
