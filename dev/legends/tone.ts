import assert from 'node:assert/strict';

// Independently locate the most energetic tone in the PCM. The two sixes
// fire three times per revolution. Either the fundamental or its second
// harmonic can dominate as the four loop gains cross over.
export function sixCylinderTones(pcm: Buffer, rate: number, cues: number[][]) {
  const frames = rate / 5;
  const segment = new Float64Array(frames);
  return [0.6, 1.5, 2, 3, 4, 5, 6, 7, 8, 9, 9.7, 10.3, 11.3, 12, 13, 16, 20].map((seconds) => {
    const start = Math.round(seconds * rate) - frames / 2;
    for (let i = 0; i < frames; i++)
      segment[i] =
        pcm.readFloatLE(8 * (start + i)) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / frames));
    let peakHz = 0,
      energy = 0;
    for (let f = 24; f <= 1400; f++) {
      const a = 2 * Math.cos((2 * Math.PI * f) / rate);
      let prev = 0,
        before = 0;
      for (let i = 0; i < frames; i++) {
        const current = segment[i]! + a * prev - before;
        before = prev;
        prev = current;
      }
      const power = prev * prev + before * before - a * prev * before;
      if (power > energy) {
        energy = power;
        peakHz = f;
      }
    }
    // The playback target slews with a 25 ms time constant, quantised to
    // 60 Hz control frames. Include one more frame for steep shift ramps.
    const i = Math.round(seconds * 60);
    const rpm = cues[i - 2]![3]!;
    const hz = rpm / 20;
    const harmonic = Math.abs(peakHz - hz) <= Math.abs(peakHz - 2 * hz) ? 1 : 2;
    const error = Math.abs(peakHz / harmonic - hz);
    assert(
      energy > 0 && error <= Math.max(3, 0.04 * hz),
      JSON.stringify({ seconds, peakHz, hz, error }),
    );
    return { seconds, rpm, hz, peakHz, harmonic, error };
  });
}

// Follow a rotating magnetic field through a 100 ms window. The two drive
// harmonics sweep upwards, the independent recovery whistle sweeps down.
export function motorTones(pcm: Buffer, rate: number, cues: number[][], levels: number[]) {
  const frames = rate / 10,
    window = new Float64Array(frames);
  const readings = [];
  for (const seconds of [
    1.8, 2.5, 3.2, 4, 5, 6, 8, 9.65, 10.5, 11.2, 11.55, 11.9, 12.3, 12.7, 13.15,
  ]) {
    const k = Math.round(seconds * 60);
    const start = Math.round(seconds * rate) - frames / 2;
    for (let i = 0; i < frames; i++)
      window[i] =
        pcm.readFloatLE(8 * (start + i)) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / frames));
    const rpm = cues[k - 2]![10]!,
      regen = cues[k]![12]! > 0;
    const orders = regen ? [6] : [4, 8];
    for (const order of orders) {
      const expected = (rpm * order) / 60;
      const { peak, hz, aboveMean } = peakNear(window, rate, expected);
      const row = { seconds, order, expected, hz, aboveMean };
      assert(
        peak > 0 && Math.abs(hz - expected) < Math.max(24, 0.045 * expected) && aboveMean > 3,
        JSON.stringify(row),
      );
      readings.push(row);
    }
  }
  assert(cues.every((c) => c[3] === c[10] && Math.abs(c[2]!) === 1));
  const idleMax = Math.max(...levels.slice(0, 55), ...levels.slice(-60));
  assert(idleMax < 1e-5);
  return { idleMax, readings };
}

// Search the spectrum rather than measuring only the commanded frequency.
function peakNear(window: Float64Array, rate: number, expected: number, maxSpan = Infinity) {
  const frames = window.length;
  const span = Math.min(maxSpan, Math.max(65, Math.round(expected * 0.1)));
  let peak = 0,
    hz = 0,
    total = 0;
  for (let f = Math.round(expected) - span; f <= Math.round(expected) + span; f++) {
    const factor = 2 * Math.cos((2 * Math.PI * f) / rate);
    let prev = 0,
      before = 0;
    for (let i = 0; i < frames; i++) {
      const now = window[i]! + factor * prev - before;
      before = prev;
      prev = now;
    }
    const energy = prev * prev + before * before - factor * prev * before;
    total += energy;
    if (energy > peak) {
      peak = energy;
      hz = f;
    }
  }
  const aboveMean = 10 * Math.log10((peak * (2 * span + 1)) / total);

  return { peak, hz, aboveMean };
}

export function hybridTones(pcm: Buffer, rate: number, cues: number[][], cylinders: number) {
  const frames = rate / 10;
  const window = new Float64Array(frames);
  const readings: {
    seconds: number;
    source: string;
    expected: number;
    hz: number;
    aboveMean: number;
  }[] = [];
  // Separate the front order from the firing harmonics in mid gears.
  // Include overrun, regenerative braking and the final idle.
  for (const seconds of [0.6, 4, 5, 6, 7, 8, 9, 10.3, 11.3, 11.55, 12, 16, 20]) {
    const cue = cues[Math.round(seconds * 60) - 2]!;
    const start = Math.round(seconds * rate) - frames / 2;
    for (let i = 0; i < frames; i++)
      window[i] =
        pcm.readFloatLE(8 * (start + i)) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / frames));
    const front = cue[10]! / (cylinders === 4 ? 15 : 30);
    const turbo = 840 * (cylinders === 4 ? 0.52 + 1.88 * cue[7]! : 0.42 + 1.63 * cue[7]!);
    // A front motor sweeping past the turbine can be louder. Split
    // the two search bands at their midpoint and verify both peaks.
    const split = Math.floor(Math.abs(front - turbo) / 2);
    const take = (source: string, expected: number) => {
      const { peak, hz, aboveMean } = peakNear(
        window,
        rate,
        expected,
        source === 'engine' ? Infinity : split,
      );
      const row = { seconds, source, expected, hz, aboveMean };
      assert(
        peak > 0 && aboveMean > 3 && Math.abs(hz - expected) < Math.max(8, 0.045 * expected),
        JSON.stringify(row),
      );
      readings.push(row);
    };
    take('engine', (cue[3]! * cylinders) / 120);
    if ([5, 6, 7, 11.3, 11.55].includes(seconds) || (cylinders === 4 && seconds === 9)) {
      assert(seconds < 10 ? cue[16]! > 0 : cue[12]! > 0);
      take('front', front);
    }
    if ([5, 6, 8, 9].includes(seconds)) take('turbo', turbo);
    assert(Math.abs(cue[16]! + cue[17]! + cue[18]! - cue[11]!) < 1e-8);
  }
  return { readings };
}
