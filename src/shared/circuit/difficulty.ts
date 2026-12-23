export const levels = ['Rookie', 'Club', 'Pro', 'Expert'] as const;
export type Difficulty = (typeof levels)[number];

// These are choices a driver can make using the pedals and steering.
// No value here goes to the drivetrain, tyre model or contact solver.
export interface DriverStyle {
  readonly specialty?: 'brake' | 'corner' | 'defend' | 'speed' | 'steady';
  readonly corner: number;
  readonly deceleration: number;
  readonly throttle: number;
  readonly lineError: number;
  readonly closingSpeed: number;
}

export const styles: Readonly<Record<Difficulty, DriverStyle>> = {
  Rookie: { corner: 3.4, deceleration: 3.45, throttle: 0.66, lineError: 0.24, closingSpeed: 3.25 },
  Club: { corner: 4.2, deceleration: 4.0, throttle: 0.83, lineError: 0.15, closingSpeed: 2.6 },
  Pro: { corner: 5.1, deceleration: 4.5, throttle: 1, lineError: 0.08, closingSpeed: 2 },
  Expert: { corner: 5.95, deceleration: 5.12, throttle: 1, lineError: 0.035, closingSpeed: 1.6 },
};
