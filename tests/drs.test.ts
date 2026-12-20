import { expect, it } from 'vitest';
import { DrsController } from '../src/renderer/create-renderer';

it('reduces 3D resolution under load and restores it at a stable 60 Hz', () => {
  const drs = new DrsController();
  const ratios: number[] = [];
  const renderer = { setPixelRatio: (ratio: number) => ratios.push(ratio) };
  for (let i = 0; i < 120; i++) drs.update(30, 0.03, renderer, 2);
  expect(drs.getScale()).toBe(0.8);
  for (let i = 0; i < 600; i++) drs.update(1000 / 60, 1 / 60, renderer, 2);
  expect(drs.getScale()).toBe(1);
  expect(Math.min(...ratios)).toBe(1.6);
  expect(ratios.at(-1)).toBe(2);
  expect(ratios.map((r) => Math.floor((720 * r) / 2))).toEqual([
    684, 648, 612, 576, 612, 648, 684, 720,
  ]);
});

it('responds to recurring missed refreshes but ignores an isolated long stall', () => {
  const drs = new DrsController();
  const ratios: number[] = [];
  const renderer = { setPixelRatio: (ratio: number) => ratios.push(ratio) };
  drs.update(1200, 0.05, renderer, 1);
  for (let i = 0; i < 120; i++) drs.update(1000 / 60, 1 / 60, renderer, 1);
  expect(ratios).toEqual([]);
  for (let i = 0; i < 240; i++) {
    const dt = (i % 5 === 0 ? 2 : 1) / 60;
    drs.update(1000 * dt, dt, renderer, 1);
  }
  expect(drs.getScale()).toBe(0.8);
  for (let i = 0; i < 600; i++) drs.update(1000 / 60, 1 / 60, renderer, 1);
  expect(drs.getScale()).toBe(1);
});
