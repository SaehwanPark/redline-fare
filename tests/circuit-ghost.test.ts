import { afterEach, expect, it, vi } from 'vitest';
import { decodeGhost, encodeGhost, frameCount, sampleGhost } from '../src/shared/circuit/ghost';
import { loadGhost, saveGhost } from '../src/ghost-store';

afterEach(() => vi.unstubAllGlobals());
const time = 0.24;
const samples = new Int32Array([
  164284, 12050, -5338, 0, 0, 0, -32767, 164484, 11950, -5338, 0, 0, 0, 32767, 164684, 11850, -5338,
  0, 0, 0, 32767, 164764, 11810, -5338, 0, 0, 0, 32767,
]);
it('keeps absolute centimetres and interpolates across quaternion sign changes and the short final frame', () => {
  const raw = encodeGhost({ time, samples });
  const lap = decodeGhost(raw, time)!;
  expect(lap.samples).toEqual(samples);
  expect(raw.byteLength).toBe(28 + frameCount(time) * 14);
  const pose = new Float64Array(7);
  sampleGhost(lap, 0.05, pose);
  expect(pose[0]).toBeCloseTo(1643.84, 6);
  expect(Math.abs(pose[6]!)).toBe(1);
  sampleGhost(lap, 0.22, pose);
  expect(pose[0]).toBeCloseTo(1647.24, 6);
  sampleGhost(lap, time, pose);
  expect(pose[1]).toBeCloseTo(118.1, 6);
});
it('silently drops incompatible times, versions, lengths, corrupted payloads and impossible jumps', () => {
  const raw = encodeGhost({ time, samples });
  expect(decodeGhost(raw, time + 0.001)).toBeNull();
  expect(decodeGhost(null, time)).toBeNull();
  expect(decodeGhost(raw.slice(0, 10), time)).toBeNull();
  for (const idx of [4, raw.length - 3]) {
    const bad = raw.slice();
    bad[idx] = bad[idx]! ^ 1;
    expect(decodeGhost(bad, time)).toBeNull();
  }
  const jump = samples.slice();
  jump[7] = jump[7]! + 2000;
  expect(decodeGhost(encodeGhost({ time, samples: jump }), time)).toBeNull();
});
it('survives an unavailable replay database', async () => {
  vi.stubGlobal('indexedDB', {
    open: () => {
      throw new DOMException('full', 'QuotaExceededError');
    },
  });
  expect(await loadGhost('quota', time)).toBeNull();
  expect(await saveGhost('quota', { time, samples })).toBe(false);
});
