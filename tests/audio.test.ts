import { expect, it } from 'vitest';
import { NearbyTraffic } from '../src/audio/nearby-traffic';
import { createNpcRenderBuffer } from '../src/shared/phase2-types';
import { VOICE_LIMIT } from '../src/audio/audio-engine';
import { skidIntensity, scrubIntensity } from '../src/audio/drive-sound';

it('keeps a voice on the same car across overtakes and packed buffer changes', () => {
  const cars = createNpcRenderBuffer(6);
  cars.count = 6;
  cars.id.set([0, 1, 2, 3, 4, 5]);
  cars.posX.set([75, 3, -11, 4, 54, 213]);
  const mixer = new NearbyTraffic();
  const playing = () => Array.from(mixer.indices, (i) => cars.id[i] ?? -1);
  mixer.update(0, 0, cars);
  expect(playing()).toEqual([1, 3, 2]);
  expect(mixer.crowd).toBeCloseTo(2 / 14);

  cars.count = 5;
  cars.id.set([4, 3, 1, 0, 2]);
  cars.posX.set([-35, 1, 7, 71, 3]);
  mixer.update(0, 0, cars);
  expect(playing()).toEqual([1, 3, 2]);
  cars.posX[2] = 91;
  mixer.update(0, 0, cars);
  expect(playing()).toEqual([4, 3, 2]);
  mixer.update(1000, 0, cars);
  expect(playing()).toEqual([-1, -1, -1]);
  expect(mixer.crowd).toBe(0);
});

it('reserves at most sixteen sources including radio and every independent cue', () => {
  expect(VOICE_LIMIT).toBeLessThanOrEqual(16);
});

it('lets scrub warn before the skid and fade as the latter takes over', () => {
  expect(scrubIntensity(0.75)).toBe(0);
  expect(scrubIntensity(0.85)).toBeCloseTo(0.5);
  expect(skidIntensity(0.95)).toBe(0);
  expect(scrubIntensity(0.95)).toBeCloseTo(1);
  expect(skidIntensity(1.06)).toBeCloseTo(0.5);
  expect(skidIntensity(1.2)).toBe(1);
  expect(scrubIntensity(1.2)).toBeLessThan(0.2);
});
