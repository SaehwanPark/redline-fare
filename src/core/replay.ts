import { isResponsePercent } from '../shared/driver-settings';
import type { DrivingMode, RawInputFrame, VehicleId } from '../shared/types';
import { isDrivingMode, isVehicleId } from '../shared/presets';

export interface ReplayHeader {
  readonly schemaVersion: 1;
  readonly seed: number;
  readonly presetId: VehicleId;
  readonly drivingMode: DrivingMode;
  readonly dtSec: number;
  readonly totalTicks: number;
}

export interface ReplayInputSample {
  readonly tick: number;
  readonly throttle: number;
  readonly brake: number;
  readonly steer: number;
  readonly handbrake: number;
  readonly isDigitalSteer: boolean;
  readonly keyboardResponse?: number;
}

export interface ReplayDocument extends ReplayHeader {
  /** Compact run-length encoded input transitions for deterministic playback. */
  readonly samples: readonly ReplayInputSample[];
}

const QUANT = 1000;

function quantize(v: number): number {
  return Math.round(v * QUANT) / QUANT;
}

/**
 * Zero-allocation ring buffer recorder storing RLE input transitions in pre-allocated typed arrays.
 * JSON serialization happens only when captureReplay() is explicitly called outside the hot loop.
 */
export class ReplayRecorder {
  private readonly maxSamples: number;
  private readonly ticks: Int32Array;
  private readonly throttle: Float32Array;
  private readonly brake: Float32Array;
  private readonly steer: Float32Array;
  private readonly handbrake: Float32Array;
  private readonly keyboardRates: Uint8Array;
  private readonly flags: Uint8Array;
  private sampleCount = 0;

  private lastThrottle = Number.NaN;
  private lastBrake = Number.NaN;
  private lastSteer = Number.NaN;
  private lastHandbrake = Number.NaN;
  private lastDigital = 255;

  private seed = 0;
  private presetId: VehicleId = 'ff_compact';
  private drivingMode: DrivingMode = 'Comfort';
  private dtSec = 1 / 120;
  private totalTicks = 0;

  constructor(maxSamples = 8192) {
    this.maxSamples = maxSamples;
    this.ticks = new Int32Array(maxSamples);
    this.throttle = new Float32Array(maxSamples);
    this.brake = new Float32Array(maxSamples);
    this.steer = new Float32Array(maxSamples);
    this.handbrake = new Float32Array(maxSamples);
    this.flags = new Uint8Array(maxSamples);
    this.keyboardRates = new Uint8Array(maxSamples);
  }

  reset(seed: number, presetId: VehicleId, drivingMode: DrivingMode, dtSec: number): void {
    this.seed = seed;
    this.presetId = presetId;
    this.drivingMode = drivingMode;
    this.dtSec = dtSec;
    this.totalTicks = 0;
    this.sampleCount = 0;
    this.lastThrottle = Number.NaN;
    this.lastBrake = Number.NaN;
    this.lastSteer = Number.NaN;
    this.lastHandbrake = Number.NaN;
    this.lastDigital = 255;
  }

  record(tick: number, input: Readonly<RawInputFrame>): void {
    this.totalTicks = tick + 1;
    const t = quantize(input.throttle);
    const b = quantize(input.brake);
    const s = quantize(input.steer);
    const h = quantize(input.handbrake);
    const d = input.isDigitalSteer ? 1 : 0;
    const rate = input.keyboardResponse ?? 100;

    if (
      t === this.lastThrottle &&
      b === this.lastBrake &&
      s === this.lastSteer &&
      h === this.lastHandbrake &&
      d === this.lastDigital &&
      rate === this.keyboardRates[this.sampleCount - 1]
    ) {
      return;
    }

    if (this.sampleCount >= this.maxSamples) return;
    const idx = this.sampleCount;
    this.ticks[idx] = tick;
    this.throttle[idx] = t;
    this.brake[idx] = b;
    this.steer[idx] = s;
    this.handbrake[idx] = h;
    this.flags[idx] = d;
    this.keyboardRates[idx] = rate;
    this.sampleCount += 1;

    this.lastThrottle = t;
    this.lastBrake = b;
    this.lastSteer = s;
    this.lastHandbrake = h;
    this.lastDigital = d;
  }

  export(): ReplayDocument {
    const samples: ReplayInputSample[] = [];
    for (let i = 0; i < this.sampleCount; i += 1) {
      const rate = this.keyboardRates[i] ?? 100;
      samples.push({
        tick: this.ticks[i] ?? 0,
        throttle: this.throttle[i] ?? 0,
        brake: this.brake[i] ?? 0,
        steer: this.steer[i] ?? 0,
        handbrake: this.handbrake[i] ?? 0,
        isDigitalSteer: (this.flags[i] ?? 1) === 1,
        ...(rate === 100 ? {} : { keyboardResponse: rate }),
      });
    }
    return {
      schemaVersion: 1,
      seed: this.seed,
      presetId: this.presetId,
      drivingMode: this.drivingMode,
      dtSec: this.dtSec,
      totalTicks: this.totalTicks,
      samples,
    };
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Validates an external replay JSON object before playback. */
export function parseReplayDocument(raw: unknown): ReplayDocument | null {
  if (!isRecord(raw) || raw.schemaVersion !== 1) return null;
  if (
    typeof raw.seed !== 'number' ||
    !Number.isFinite(raw.seed) ||
    !isVehicleId(raw.presetId) ||
    !isDrivingMode(raw.drivingMode) ||
    typeof raw.dtSec !== 'number' ||
    !Number.isFinite(raw.dtSec) ||
    raw.dtSec <= 0 ||
    typeof raw.totalTicks !== 'number' ||
    !Number.isInteger(raw.totalTicks) ||
    raw.totalTicks < 0 ||
    !Array.isArray(raw.samples)
  ) {
    return null;
  }
  const samples: ReplayInputSample[] = [];
  for (const item of raw.samples) {
    if (
      !isRecord(item) ||
      typeof item.tick !== 'number' ||
      !Number.isInteger(item.tick) ||
      item.tick < 0 ||
      typeof item.throttle !== 'number' ||
      !Number.isFinite(item.throttle) ||
      typeof item.brake !== 'number' ||
      !Number.isFinite(item.brake) ||
      typeof item.steer !== 'number' ||
      !Number.isFinite(item.steer) ||
      typeof item.handbrake !== 'number' ||
      !Number.isFinite(item.handbrake) ||
      typeof item.isDigitalSteer !== 'boolean' ||
      (item.keyboardResponse !== undefined && !isResponsePercent(item.keyboardResponse))
    ) {
      return null;
    }
    samples.push({
      tick: item.tick,
      throttle: item.throttle,
      brake: item.brake,
      steer: item.steer,
      handbrake: item.handbrake,
      isDigitalSteer: item.isDigitalSteer,
      ...(item.keyboardResponse === undefined ? {} : { keyboardResponse: item.keyboardResponse }),
    });
  }
  return {
    schemaVersion: 1,
    seed: raw.seed,
    presetId: raw.presetId,
    drivingMode: raw.drivingMode,
    dtSec: raw.dtSec,
    totalTicks: raw.totalTicks,
    samples,
  };
}
