import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import type { HeadlessSimulation } from '../../src/core';
import { DRIVING_MODE_ORDER, VEHICLE_PRESET_ORDER, radToDeg, yawFromQuat } from '../../src/shared';
import { makeInput } from './scenarios';

const targets = [
  [30, 10, 12],
  [40, 15, 18],
  [50, 22, 25],
  [60, 30, 35],
  [70, 40, 45],
] as const;

export function keyboardTurns(sim: HeadlessSimulation, seed: number, measure: boolean) {
  const v = sim.getSnapshot();
  function enter(speed: number) {
    sim.reset(seed);
    sim.teleportToPose(0, 900, 0);
    for (let i = 0; i < 6000 && v.speedKmh < speed; i++) sim.step(makeInput(1));
    assert(
      v.speedKmh >= speed && v.speedKmh < speed + 0.35,
      [v.presetId, speed, v.speedKmh].join(' '),
    );
    assert.equal(v.engineLoad, 1);
  }
  function turn(speed: number, dir: number) {
    enter(speed);
    const z = v.position.z;
    let wheel = 0,
      yaw = 0,
      front = 0,
      cut = 0,
      peakSlip = 0;
    for (let i = 1; i <= 1200; i++) {
      sim.step(makeInput(1, 0, dir));
      const angle = radToDeg(yawFromQuat(v.rotation)) * dir;
      assert(v.uprightDot > 0.94 && v.totalCollisions === 0 && Number.isFinite(angle));
      cut = Math.max(cut, 1 - v.engineLoad);
      peakSlip = Math.max(peakSlip, Math.abs(v.slipAngleDeg));
      if (i === 120) {
        wheel = radToDeg(v.steeringAngleRad) * dir;
        yaw = angle;
        front = radToDeg(Math.abs(v.wheels[0].slipAngleRad));
      }
      if (speed === 25 ? Math.abs(angle) >= 179 : angle >= 90)
        return {
          speed,
          dir,
          forward: z - v.position.z,
          seconds: i / 120,
          exit: v.speedKmh,
          wheel,
          yaw,
          front,
          cut,
          peakSlip,
        };
    }
    throw Error('Turn timeout');
  }
  const rows = targets.flatMap(([speed]) => [turn(speed, 1), turn(speed, -1)]);
  writeFileSync('artifacts/keyboard-turns.json', JSON.stringify(rows, null, 2));
  console.table(
    rows.map((row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, +v.toFixed(2)]))),
  );
  if (measure) return;
  for (const [speed, low, high] of targets) {
    const pair = rows.filter((r) => r.speed === speed);
    for (const r of pair) assert(r.forward >= low && r.forward <= high, JSON.stringify(r));
    assert(Math.abs(pair[0]!.forward - pair[1]!.forward) <= 0.5);
  }
  for (const id of VEHICLE_PRESET_ORDER) {
    sim.setPresetById(id);
    for (const mode of DRIVING_MODE_ORDER) {
      sim.setDrivingMode(mode);
      const u = turn(25, 1);
      for (let i = 0; i < 240; i++) sim.step(makeInput());
      assert(
        u.peakSlip < 60 &&
          Math.abs(radToDeg(yawFromQuat(v.rotation))) > 155 &&
          Math.abs(v.slipAngleDeg) < 2,
      );
      for (const speed of [50, 90, 120]) {
        for (const hold of speed === 50 ? [84] : [18, 48]) {
          enter(speed);
          for (let i = 0; i < hold * 2 + 240; i++) {
            sim.step(makeInput(1, 0, i < hold ? 1 : i < hold * 2 ? -1 : 0));
            assert(
              v.uprightDot > 0.94 && Math.abs(v.slipAngleDeg) < 45 && Math.abs(v.yawRateRadS) < 2,
              [id, mode, speed, hold, i, v.slipAngleDeg, v.yawRateRadS].join(' '),
            );
            if (i >= hold * 2 + 100 || hold === 18 || mode === 'Drift')
              assert.equal(v.engineLoad, 1);
          }
        }
      }
    }
  }
}
