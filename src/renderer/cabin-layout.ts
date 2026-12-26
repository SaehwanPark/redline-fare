import type { VehiclePreset } from '../shared/presets';
import { carId, type CarId } from '../shared/fleet';
import { roadRoof } from './vehicle-coachwork';
import { trackBodyY } from './vehicle-arches';

type Interior = 'road' | 'classic' | 'sport' | 'performance' | 'prototype';
function seat(
  style: Interior,
  x: number,
  z: number,
  headroom: number,
  rim: number,
  ratio: number,
  accent: number,
  scale: number,
) {
  return { style, x, z, headroom, rim, ratio, accent, scale };
}
// Original art direction in chassis metres, not homologation data. x is
// positive to the right. Keep both narrow prototype seats inside the canopy.
const seats: Record<CarId, ReturnType<typeof seat>> = {
  ff_compact: seat('road', -0.352, 0.16, 0.175, 0.18, 13.5, 0x52d6da, 240),
  ff_exec: seat('road', -0.374, 0.245, 0.181, 0.186, 14.4, 0xa5d7ff, 280),
  fr_coupe: seat('performance', -0.351, 0.265, 0.158, 0.172, 12.2, 0xff774e, 320),
  fr_grand: seat('performance', -0.364, 0.288, 0.164, 0.177, 12.7, 0xedbb73, 320),
  awd_hatch: seat('road', -0.37, 0.154, 0.179, 0.179, 12.8, 0x77e688, 280),
  awd_rally: seat('sport', -0.357, 0.138, 0.169, 0.176, 12.1, 0xffbe37, 280),
  rr_targa: seat('classic', -0.343, 0.04, 0.159, 0.182, 13.2, 0x82d8b9, 320),
  rr_classic: seat('classic', -0.338, 0.065, 0.162, 0.186, 13.6, 0xffda83, 320),
  gc8: seat('sport', 0.335, 0.16, 0.165, 0.174, 11.8, 0xff5839, 320),
  evo6: seat('sport', 0.348, 0.178, 0.173, 0.171, 11.4, 0xffdf42, 320),
  r32: seat('sport', 0.343, 0.214, 0.162, 0.178, 12.4, 0x78acff, 320),
  ae86: seat('classic', 0.316, 0.193, 0.166, 0.181, 14.1, 0xffa650, 240),
  nsx: seat('sport', 0.344, 0.025, 0.159, 0.173, 12.1, 0x54ebe1, 320),
  gt2: seat('performance', -0.342, 0.19, 0.174, 0.17, 11.7, 0xffbb23, 400),
  gt3: seat('performance', -0.348, 0.147, 0.179, 0.169, 11.4, 0x36d9bc, 360),
  one: seat('performance', -0.308, 0.035, 0.175, 0.165, 10.8, 0x53f0ec, 400),
  idr: seat('prototype', -0.048, 0.057, 0.163, 0.158, 9.2, 0xe1ff51, 320),
  evo: seat('prototype', 0.092, 0.062, 0.171, 0.155, 9.8, 0xff7053, 400),
};

// Heights on the crown of each model at the seat, before the roof scoop.
// Only the two GT cars use the offset shared by the road coachwork.
function cabinRoof(p: Readonly<VehiclePreset>) {
  switch (p.track?.model) {
    case 'idr':
      return 0.416;
    case 'evo':
      return 0.464;
    case 'one':
      return 0.552;
    case 'gt2':
      return trackBodyY + 0.246;
    case 'gt3':
      return trackBodyY + 0.272;
    default:
      return roadRoof(p);
  }
}
export function cabinLayout(p: Readonly<VehiclePreset>) {
  const id = carId(p),
    fit = seats[id];
  const roof = cabinRoof(p);
  return {
    id,
    drop: fit.style === 'prototype' ? 0.355 : fit.style === 'performance' ? 0.333 : 0.344,
    ...fit,
    y: roof - fit.headroom,
    sign: fit.x > 0 ? 1 : -1,
    roof,
    width: p.halfWidthM,
    nose: p.halfLengthM + fit.z,
    paint: p.bodyColorHex,
    electric: id === 'idr',
  };
}
export type CabinLayout = ReturnType<typeof cabinLayout>;
