import assert from 'node:assert/strict';
import { HeadlessSimulation } from '../../src/core/simulation';
import { WHITEBOX_TEST_TRACK } from '../../src/data/whitebox-track';
import { MouseSteering } from '../../src/input/mouse-steering';
import { DEFAULT_SETTINGS } from '../../src/shared/driver-settings';
import { radToDeg } from '../../src/shared/math';
import { DRIVING_MODE_ORDER, VEHICLE_PRESET_ORDER } from '../../src/shared/presets';
import { FIXED_DT } from '../../src/shared/types';
import { makeInput } from './scenarios';

const sim = await HeadlessSimulation.create({
  layout: {
    ...WHITEBOX_TEST_TRACK,
    halfExtentM: 1000,
    cones: [],
    walls: [],
    curbs: [],
    surfacePads: [],
  },
  presetId: 'ff_compact',
  drivingMode: 'Comfort',
  seed: 20261220,
});

const speedFactor = DEFAULT_SETTINGS.mouse / 100;

const v = sim.getSnapshot();
const angle = () => radToDeg((v.wheels[0].steerAngleRad + v.wheels[1].steerAngleRad) * 0.5);
type Device = 'key' | 'wheel' | 'mouse' | 'nudge';

// Match the entire approach and the physical front axle at the instant of release.
// A wheel reports a centred analog axis, a key goes up, and the mouse stops or moves back 3 px.
function run(speed: number, dx: number, device: Device, sweep = false) {
  sim.reset(20261220);
  const axis = new MouseSteering(sim.getPreset().assist);
  const input = makeInput(0, 0, 0, 0, false);
  for (let i = 0; i < 120; i++) sim.step(input);
  input.throttle = 0.65;
  for (let i = 0; i < 1600 && v.speedKmh < speed; i++) sim.step(input);
  assert(v.speedKmh >= speed);
  input.throttle = 0;
  if (sweep) {
    // Also approach with real gestures. Press A/D for 100 ms or move the
    // mouse 300 px over 200 ms. Match the analog axis to the mouse curve.
    input.isDigitalSteer = device === 'key';
    for (let i = 0; i < 24; i++) {
      axis.move(Math.round(((i + 1) * dx) / 24) - Math.round((i * dx) / 24), speedFactor);
      axis.advance();
      input.steer = input.isDigitalSteer ? (i < 12 ? 0 : -Math.sign(dx)) : axis.steer;
      sim.step(input);
    }
  } else {
    axis.move(dx, speedFactor);
    input.steer = axis.steer;
    for (let i = 0; i < 36; i++) sim.step(input);
  }
  const initial = angle();
  const direction = Math.sign(initial);
  const threshold = Math.abs(initial) * 0.1;
  if (device === 'nudge') axis.move(-Math.sign(dx) * 3, speedFactor);
  input.isDigitalSteer = device === 'key';
  let ticks = 0,
    center = 0,
    overshoot = 0;
  for (let i = 1; i <= 120; i++) {
    axis.advance();
    input.steer = device === 'key' || device === 'wheel' ? 0 : axis.steer;
    sim.step(input);
    const current = angle() * direction;
    if (Math.abs(current) > threshold) ticks = i;
    if (Math.abs(current) > 0.05) center = i;
    overshoot = Math.max(overshoot, -current);
  }
  return {
    initial,
    ms: Math.round((ticks + 1) * FIXED_DT * 1000),
    neutral: Math.round((center + 1) * FIXED_DT * 1000),
    overshoot,
  };
}

function compareReturns() {
  const rows = [];
  for (const speed of [0, 35, 50, 65])
    for (const dx of [120, 300, 560, -120, -300, -560]) {
      const key = run(speed, dx, 'key'),
        wheel = run(speed, dx, 'wheel'),
        mouse = run(speed, dx, 'mouse'),
        nudge = run(speed, dx, 'nudge');
      assert(Math.abs(key.initial) > 1 && key.initial * dx < 0);
      for (const sample of [wheel, mouse, nudge]) {
        assert.equal(sample.initial, key.initial);
        assert(sample.overshoot < 0.05 && sample.neutral < 450);
      }
      // Compare actual wheel motion through both the curve and the tires. A
      // short pause allows for gaps between mouse events. The quick return
      // should track a spring-centred analog axis to within one 20 Hz frame.
      assert(mouse.ms <= 300 && mouse.ms <= Math.max(key.ms, wheel.ms) + 150);
      assert(nudge.ms <= wheel.ms + 50 && nudge.ms <= mouse.ms - 30);
      rows.push({
        speed,
        dx,
        initial: +key.initial.toFixed(2),
        key: key.ms,
        wheel: wheel.ms,
        mouse: mouse.ms,
        nudge: nudge.ms,
        neutral: mouse.neutral,
        fast: nudge.neutral,
        overshoot: +mouse.overshoot.toFixed(3),
      });
    }
  for (const left of rows.filter((r) => r.dx < 0)) {
    const right = rows.find((r) => r.speed === left.speed && r.dx === -left.dx)!;
    assert(Math.abs(left.mouse - right.mouse) <= 10 && Math.abs(left.nudge - right.nudge) <= 10);
  }
  return rows;
}

try {
  // A real 100 ms key press produces different angles on different cars.
  // Use the starter car for gestures, and match the angles for fleet tests.
  for (const dx of [-300, 300]) {
    const key = run(50, dx, 'key', true);
    const wheel = run(50, dx, 'wheel', true);
    const mouse = run(50, dx, 'mouse', true);
    const nudge = run(50, dx, 'nudge', true);
    for (const sample of [key, wheel, mouse, nudge]) {
      assert(Math.abs(sample.initial + Math.sign(dx) * 5) < 0.5);
      assert(sample.overshoot < 0.05 && sample.neutral < 350);
    }
    assert(key.ms < wheel.ms && nudge.ms < mouse.ms && nudge.ms <= wheel.ms + 50);
    assert(mouse.ms - wheel.ms < 100);
    console.log({ dx, key, wheel, mouse, nudge });
  }
  if (process.argv.includes('--all')) {
    const rows = [];
    for (const id of VEHICLE_PRESET_ORDER) {
      sim.setPresetById(id);
      for (const mode of DRIVING_MODE_ORDER) {
        sim.setDrivingMode(mode);
        rows.push(...compareReturns());
      }
    }
    console.log({
      runs: rows.length,
      maxMouseMs: Math.max(...rows.map((r) => r.mouse)),
      maxNudgeMs: Math.max(...rows.map((r) => r.nudge)),
      maxNeutralMs: Math.max(...rows.map((r) => r.neutral)),
      maxOvershootDeg: Math.max(...rows.map((r) => r.overshoot)),
    });
  } else console.table(compareReturns().filter((r) => r.dx > 0));
} finally {
  sim.dispose();
}
