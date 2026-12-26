import type { Framing } from './view';

// A rigid dolly sits behind the same world-space origin for every car.
// Only the field of view opens at speed.
export const fixed: Framing = ({ t }) => ({
  back: 6.25,
  height: 1.48,
  focus: 7,
  aim: 0.1,
  degrees: 55 + 10 * t,
});
