import { afterEach, expect, it, vi } from 'vitest';
import { DriveTrophy } from '../src/drive-trophy';
import { CleanRun } from '../src/shared/circuit/clean-run';
import { trophies, type Receipt } from '../src/trophy-store';

afterEach(() => {
  vi.restoreAllMocks();
});

function challenge() {
  const run = new CleanRun();
  const claim = new DriveTrophy(run, { route: 'gp', car: 'r32' });
  const updates: ((receipt: Receipt) => void)[] = [];
  vi.spyOn(trophies, 'save').mockImplementation(async (_item, notify) => {
    updates.push(notify!);
    return 'failed';
  });
  return { run, claim, updates };
}
it('shows one receipt at a flying finish and prioritizes the first fault on the following lap', () => {
  const { run, claim, updates } = challenge();
  const now = vi.spyOn(performance, 'now').mockReturnValue(120);
  expect(claim.status).toBe('ready');
  run.begin(1);
  expect(claim.status).toBe('active');
  run.finish(240, 240);
  run.begin(240);
  claim.capture();
  expect(claim.status).toBe('saving');
  updates[0]!('failed');
  expect(claim.status).toBe('failed');
  updates[0]!('first');
  claim.capture();
  expect(claim.status).toBe('first');
  now.mockReturnValue(5120);
  expect(claim.status).toBe('active');
  run.reject(300, 'wall');
  run.reject(301, 'vehicle');
  run.finish(480, 480);
  run.begin(480);
  claim.capture();
  expect(claim.status).toBe('wall');
  expect(claim.earned).toBe(true);
  expect(updates).toHaveLength(1);
  run.finish(720, 720);
  claim.capture();
  updates[1]!('repeat');
  expect(claim.status).toBe('repeat');
  expect(claim.cleanFinishes).toBe(2);
  expect(run.completed).toBe(3);
  expect(claim.earned).toBe(true);
});
it('keeps a delayed retry from overwriting a subsequent result or a new session', () => {
  const { run, claim, updates } = challenge();
  run.begin(0);
  run.finish(120, 120);
  claim.capture();
  updates[0]!('failed');
  run.begin(120);
  run.finish(240, 240);
  claim.capture();
  updates[1]!('first');
  updates[0]!('repeat');
  expect(claim.status).toBe('first');
  run.stop('reset');
  claim.restart();
  updates[1]!('first');
  expect(claim.earned).toBe(false);
  expect(claim.cleanFinishes).toBe(0);
  expect(claim.status).toBe('ready');
  run.begin(3);
  claim.capture();
  run.stop('recovery');
  expect(claim.status).toBe('recovery');
});
it('offers no clean challenge on a short drill', () => {
  const c = new DriveTrophy(undefined, { route: 'down', car: 'evo' });
  c.capture();
  expect(c.status).toBeNull();
});
