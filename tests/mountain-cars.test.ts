import { it, expect } from 'vitest';
import { evaluateTorqueCurve } from '../src/physics/drivetrain';
import { guideProfile } from '../src/data/guide-profile';
import {
  VEHICLE_PRESET_ORDER,
  wheelRadius,
  wheelHalfTrack,
  wheelMount,
  tyreWidthScale,
} from '../src/shared/presets';
import { mountainModels, mountainOrder, mountainPreset } from '../src/shared/mountain-cars';
import { mountainKey } from '../src/shared/mountain';
import { DEFAULT_SETTINGS, STOCK_ASSISTS } from '../src/shared/driver-settings';
import { decodeGhost, encodeGhost, frameCount } from '../src/shared/circuit/ghost';
import { slope } from '../dev/mountain/slope';

const ratings = {
  gc8: {
    mass: 1270,
    wheelbase: 2520,
    tracks: [1470, 1460],
    radius: 305.7,
    gears: [3.166, 1.882, 1.296, 0.972, 0.738],
    final: 4.444,
    reverse: 3.333,
    nm: 353,
    rpm: 4000,
    kw: 206,
    peak: 6500,
  },
  evo6: {
    mass: 1360,
    wheelbase: 2510,
    tracks: [1510, 1505],
    radius: 317.15,
    gears: [2.785, 1.95, 1.407, 1.031, 0.761],
    final: 4.529,
    reverse: 3.416,
    nm: 373,
    rpm: 3000,
    kw: 206,
    peak: 6500,
  },
  r32: {
    mass: 1430,
    wheelbase: 2615,
    tracks: [1480, 1480],
    radius: 315.7,
    gears: [3.214, 1.925, 1.302, 1, 0.752],
    final: 4.111,
    reverse: 3.369,
    nm: 353,
    rpm: 4400,
    kw: 206,
    peak: 6800,
  },
  ae86: {
    mass: 940,
    wheelbase: 2400,
    tracks: [1355, 1345],
    radius: 294.6,
    gears: [3.587, 2.022, 1.384, 1, 0.861],
    final: 4.3,
    reverse: 3.484,
    nm: 149.06,
    rpm: 5200,
    kw: 95.6,
    peak: 6600,
  },
  nsx: {
    mass: 1350,
    wheelbase: 2530,
    tracks: [1510, 1530],
    radius: 315.7,
    gears: [3.071, 1.952, 1.4, 1.033, 0.771],
    final: 4.062,
    reverse: 3.186,
    nm: 294.2,
    rpm: 5400,
    kw: 206,
    peak: 7300,
  },
};

it.each(mountainModels)(
  '%s matches published dimensions, gearing and power within the registered tolerances',
  (id) => {
    const ref = ratings[id],
      p = mountainPreset(id),
      d = p.drivetrain;
    expect(p.massKg).toBe(ref.mass);
    expect((p.frontAxleZM + p.rearAxleZM) * 1000).toBeCloseTo(ref.wheelbase, 5);
    expect(Math.abs(p.wheelRadiusM * 1000 - ref.radius)).toBeLessThanOrEqual(1);
    for (const width of ref.tracks)
      expect(Math.abs(p.halfTrackM * 2000 - width)).toBeLessThanOrEqual(10.00001);
    expect(d.gearRatios).toEqual(ref.gears);
    expect(d.finalDriveRatio).toBe(ref.final);
    expect(d.reverseRatio).toBe(ref.reverse);
    let nm = 0,
      kw = 0,
      rpm = 0,
      peak = 0;
    for (let i = d.idleRpm; i <= d.maxRpm; i++) {
      const t = d.peakTorqueNm * evaluateTorqueCurve(i, d),
        power = (t * i * Math.PI) / 30000;
      if (t > nm) {
        nm = t;
        rpm = i;
      }
      if (power > kw) {
        kw = power;
        peak = i;
      }
    }
    expect(Math.abs(nm / ref.nm - 1)).toBeLessThan(0.01);
    expect(Math.abs(kw / ref.kw - 1)).toBeLessThan(0.01);
    expect(Math.abs(rpm - ref.rpm)).toBeLessThanOrEqual(100);
    expect(Math.abs(peak - ref.peak)).toBeLessThanOrEqual(100);
    const limits = guideProfile(p, 'Sport', STOCK_ASSISTS);
    expect(limits.lateral).toHaveLength(16);
    expect(limits.braking).toHaveLength(16);
    expect(limits.braking.every((x) => x > 0)).toBe(true);
    expect(() =>
      guideProfile({ ...p, mountain: { ...p.mountain!, version: 99 } }, 'Sport', STOCK_ASSISTS),
    ).toThrow();
  },
);

it.each(mountainModels)(
  '%s keeps the base rig and other fixed specs out of its personal ghost slot',
  (id) => {
    const track = slope(),
      p = mountainPreset(id),
      meta = p.mountain!;
    const key = mountainKey(track, id, DEFAULT_SETTINGS);
    const samples = new Int32Array(frameCount(3) * 7);
    for (let i = 6; i < samples.length; i += 7) samples[i] = 32767;
    const bytes = encodeGhost({ time: 3, samples }, key);
    expect(decodeGhost(bytes, 3, key)).toBeTruthy();
    expect(VEHICLE_PRESET_ORDER).toHaveLength(8);
    expect(key).toContain(':' + id + ':stock:' + meta.version + ':Sport:' + meta.physics + ':');
    const other = mountainOrder
      .filter((x) => x !== id)
      .map((x) => mountainKey(track, x, DEFAULT_SETTINGS));
    other.push(
      key.replace(':stock:' + meta.version + ':', ':stock:99:'),
      key.replace(':Sport:' + meta.physics + ':', ':Sport:99:'),
    );
    for (const k of other) expect(decodeGhost(bytes, 3, k)).toBeNull();
    expect(mountainKey(track, p.id, DEFAULT_SETTINGS)).toContain(':stock:1:Sport:3:');
  },
);

it('keeps the mid-engine axle layout and staggered tyres independent of the RR rig', () => {
  const p = mountainPreset('nsx');
  expect(p.drivetrain.type).toBe('MR');
  expect(p.mountain).toMatchObject({ position: 'mid', driven: 'rear', engine: 'v6' });
  expect(p.drivetrain.frontTorqueSplit).toBe(0);
  expect(p.drivetrain.liftOffOversteerFactor).toBeLessThan(0.35);
  for (let i = 0; i < 4; i++) {
    expect(wheelRadius(p, i)).toBeCloseTo(i < 2 ? 0.293 : 0.3157, 6);
    expect(wheelHalfTrack(p, i) * 2).toBeCloseTo(i < 2 ? 1.51 : 1.53);
    expect(tyreWidthScale(p, i) * 0.21).toBeCloseTo(i < 2 ? 0.205 : 0.225);
    expect(wheelMount(p, i) - wheelRadius(p, i)).toBeCloseTo(
      wheelMount(p, 3) - wheelRadius(p, 3),
      6,
    );
  }
});
