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
