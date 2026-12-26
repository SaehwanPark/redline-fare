import { HeadlessSimulation } from './core';
import { circuitLayout, type Track } from './shared/circuit/track';
import { mountainPreset, type MountainCar } from './shared/mountain-cars';

export async function mountainSimulation(
  track: Track,
  start: number,
  car: MountainCar,
  seed: number,
) {
  const preset = mountainPreset(car);
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, start),
    presetId: preset.id,
    drivingMode: 'Sport',
    seed,
  });
  if (preset.mountain || preset.track) sim.loadPreset(preset, true);
  return sim;
}
