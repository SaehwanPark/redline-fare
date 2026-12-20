import { isRollingSpeed } from '../../src/shared/tire-feedback';
import type { VehicleSnapshot } from '../../src/shared/types';

// Check every contact, including undriven wheels during braking. A quiet HUD
// by itself would not catch lost traction or a stopped handbrake wheel.
export function rollingError(v: Readonly<VehicleSnapshot>, elasticLimit: number): string | null {
  if (!isRollingSpeed(v.speedMs)) return null;
  if (v.tireCue !== 'quiet') return v.tireCue;
  for (const w of v.wheels) {
    if (!w.grounded) continue;
    if (Math.abs(w.slipRatio) > elasticLimit + 1e-6)
      return 'wheel ' + w.index + ' longitudinal slip ' + w.slipRatio;
    if (Math.abs(w.slipAngleRad) >= 0.12)
      return 'wheel ' + w.index + ' lateral slip ' + w.slipAngleRad;
    if (Math.abs(v.forwardSpeedMs) > 4 && Math.abs(w.angularVelocity) < 0.01)
      return 'wheel ' + w.index + ' locked';
  }
  return null;
}
