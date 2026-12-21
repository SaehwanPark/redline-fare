import type { VehicleSnapshot } from '../../src/shared/types';

export function sample(v: Readonly<VehicleSnapshot>) {
  return {
    tick: v.tick,
    speed: v.speedKmh,
    p: { ...v.position },
    rotation: { ...v.rotation },
    omega: { ...v.angularVelocity },
    pitch: v.weightTransfer.pitchRad,
    roll: v.weightTransfer.rollRad,
    impulse: v.lastImpulseNs,
    wheels: v.wheels.map((w) => [
      w.grounded,
      w.surface,
      w.normalLoadN,
      w.slipAngleRad,
      w.slipRatio,
      w.suspensionLength,
    ]),
  };
}
