import { chaseProfile as baseline } from '../../src/renderer/chase-profile';

// Vite resolves the rig's profile here only in the comparison build.
const alt = new URLSearchParams(location.search).get('camera');
export const chaseProfile = {
  ...baseline,
  ...(alt === 'wide' && { lowFov: baseline.lowFov + 5, highFov: baseline.highFov + 5 }),
  ...(alt === 'far' && {
    nearDistance: baseline.nearDistance + 1,
    farDistance: baseline.farDistance + 1,
  }),
  ...(alt === 'velocity' && { velocityWeight: 0.75 }),
};
