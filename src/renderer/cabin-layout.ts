import type { VehiclePreset } from '../shared/presets';
import { roadRoof } from './vehicle-coachwork';
import { trackBodyY } from './vehicle-arches';

// The same chassis origin and roof as the road meshes, in metres. A seat
// follows the interpolation of the sprung body, not the next physics pose.
export function cabinLayout(p: Readonly<VehiclePreset>) {
  const right = !!p.mountain;
  const sign = right ? 1 : -1;
  const roof = p.track ? trackBodyY + (p.track.model === 'gt3' ? 0.272 : 0.246) : roadRoof(p);
  const headroom = right ? 0.165 : 0.175;
  const x = sign * p.halfWidthM * 0.396;
  const y = roof - headroom;
  const z = p.mountain?.position === 'mid' ? 0.025 : 0.16;
  const rim = right ? 0.174 : 0.18;
  return {
    x,
    y,
    z,
    sign,
    roof,
    headroom,
    rim,
    width: p.halfWidthM,
    nose: p.halfLengthM + z,
    paint: p.bodyColorHex,
    accent: right ? 0xff5839 : 0x52d6da,
    ratio: right ? 11.8 : 13.5,
  };
}
export type CabinLayout = ReturnType<typeof cabinLayout>;
