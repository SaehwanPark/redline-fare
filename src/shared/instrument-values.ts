import type { VehicleSnapshot } from './types';
type Drive = Pick<VehicleSnapshot, 'engineRpm' | 'track'>;
export function displayedRpm(v: Readonly<Drive>) {
  return Math.round(
    v.track?.cylinders === 0 ? (v.track.electric?.motorRpm ?? v.engineRpm) : v.engineRpm,
  );
}
export function displayedSpeed(kmh: number) {
  return Math.round(Math.abs(kmh));
}
// The last three atlas cells are reverse, neutral and electric drive.
export const gearSymbols = '0123456789RND';
export function displayedGear(gear: number, electric: boolean) {
  return gear < 0 ? 10 : gear === 0 ? 11 : electric ? 12 : gear;
}
