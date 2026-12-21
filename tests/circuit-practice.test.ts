import { expect, it } from 'vitest';
import { parseSetup } from '../src/shared/circuit/setup';
import { PracticeTimer } from '../src/shared/circuit/practice';
import { parseTrack } from '../src/shared/circuit/track';
import lab from '../dev/circuit/lab.json';

it('interpolates the start and finish of a sector across the seam, without counting the approach', () => {
  const track = parseTrack(lab, 'lab');
  const run = new PracticeTimer(track, { name: 'short', from: 0, to: 2 });
  run.advance(360, track.length - 0.2, 80, null);
  expect(run.started).toBe(false);
  run.advance(361, 0.6, 100, null);
  expect(run.entry).toBeCloseTo(85);
  run.advance(362, 1.6, 70, null);
  run.advance(363, 2.1, 80, null);
  expect(run.minimum).toBe(70);
  expect(run.exit).toBeCloseTo(78);
  expect(run.elapsed).toBeCloseTo(2.55 / 120, 8);
  expect(run.done).toBe(true);
  run.advance(364, 2.4, 74, 'outside');
  expect(run.fault).toBeNull();
});

it('keeps practice mutually exclusive with a saved attack even for a malformed menu state', () => {
  expect(parseSetup({ attack: true, practice: 0 })).toMatchObject({ attack: false, practice: 0 });
  for (const practice of [-1, 8, 3.4, '1', NaN]) {
    expect(parseSetup({ id: 'gp', practice })).toMatchObject({ attack: true, practice: null });
  }
});
