import { LEGEND_PHYSICS_VERSION, LEGEND_SETUP_VERSION } from '../shared/circuit/challenge';
import { PHYSICS_VERSION } from '../shared/circuit/timing';
import type { GuideProfile } from '../shared/circuit/guide';
import type { DriverAssists } from '../shared/driver-settings';
import type { DrivingMode, VehiclePreset } from '../shared/presets';
import mountain from './generated/mountain-limits.json';
import measured from './generated/guide-limits.json';

function decode(values: readonly number[]) {
  return values.map((value, i) => value / (i % 2 ? 100 : 36));
}

// Read the staged car, including stock-only grids, rather than the last car
// selected in the garage. Curves are decoded only when entering the course.
export function guideProfile(
  spec: Readonly<VehiclePreset>,
  mode: DrivingMode,
  assists: DriverAssists,
): GuideProfile {
  if (spec.mountain) {
    const p = mountain[spec.mountain.id];
    if (
      mode !== 'Sport' ||
      p.version !== spec.mountain.version ||
      p.physics !== spec.mountain.physics
    )
      throw Error('Mountain guide measurements out of date');
    return { lateral: decode(p.lateral), braking: decode(p.braking), launch: p.launch / 36 / 6 };
  }
  const model = spec.track?.model;
  const key = model ? (`${model}:Sport` as const) : (`${spec.id}:${mode}` as const);
  const p = measured.profiles[key];
  const s = p.springs.indexOf(spec.suspension.springRateNm);
  const t = p.mu.indexOf(spec.tire.peakMu);
  const b = p.brakes.indexOf(spec.brakeForceMaxN);
  const u = p.torque.indexOf(spec.drivetrain.peakTorqueNm);
  if (
    Math.min(s, t, b, u) < 0 ||
    measured.road !== PHYSICS_VERSION ||
    measured.legends !== LEGEND_PHYSICS_VERSION ||
    measured.setup !== LEGEND_SETUP_VERSION
  )
    throw Error('Circuit guide measurements out of date');
  const corner = 3 * s + t,
    stop = 3 * corner + b;
  const lateral = decode(p.lateral[corner]!);
  const braking = decode(p.braking[stop]!);
  // Estimate the effects of personal assists from the isolated sweeps at
  // both ends of the suspension/tire range. Don't credit extra grip for
  // disabling an assist or combine the same penalty twice.
  if (!model) {
    const blend = (s + t) / 4;
    const weights = [
      Math.max(0, 100 - assists.response) / 50,
      Math.max(0, assists.response - 100) / 50,
      1 - assists.countersteer / 100,
      1 - assists.stability / 100,
    ];
    for (let i = 1; i < lateral.length; i += 2) {
      let loss = 0;
      for (let j = 0; j < weights.length; j++) {
        const stock = p.assisted[j]![i]! / p.lateral[0]![i]!;
        const tuned = p.assisted[j + 4]![i]! / p.lateral[8]![i]!;
        loss = Math.max(loss, weights[j]! * (1 - stock * (1 - blend) - tuned * blend));
      }
      lateral[i] = lateral[i]! * (1 - loss);
    }
  }
  return { lateral, braking, launch: p.launch[stop * 3 + u]! / 36 / 6 };
}
