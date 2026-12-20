import { DEFAULT_MIX, type AudioMix } from './audio-mix';

export const CONTROL_SCHEMES = ['keyboard', 'mouse_steer', 'mouse_freelook'] as const;
export type ControlScheme = (typeof CONTROL_SCHEMES)[number];
export type GraphicsPreset = 'adaptive' | 'performance' | 'quality';

export interface DriverSettings {
  readonly graphics: GraphicsPreset;
  readonly guide: boolean;
  readonly scheme: ControlScheme;
  /** Percent of the stock control response. Does not change the chassis. */
  readonly keyboard: number;
  readonly mouse: number;
  readonly freelook: number;
  readonly muted: boolean;
  readonly mix: Readonly<AudioMix>;
}

export const DEFAULT_SETTINGS: DriverSettings = {
  graphics: 'adaptive',
  guide: true,
  scheme: 'keyboard',
  keyboard: 100,
  mouse: 100,
  freelook: 100,
  muted: false,
  mix: DEFAULT_MIX,
};

export function isResponsePercent(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 50 && value <= 150;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function volume(value: unknown, fallback: number) {
  return typeof value === 'number' && value >= 0 && value <= 1 ? value : fallback;
}

/** Validate each preference independently. A corrupt slider must not unmute a driver. */
export function parseDriverSettings(data: unknown): DriverSettings {
  if (!isRecord(data)) return DEFAULT_SETTINGS;
  const { graphics, guide, scheme, keyboard, mouse, freelook, muted, mix } = data;
  return {
    graphics:
      graphics === 'performance' || graphics === 'quality' ? graphics : DEFAULT_SETTINGS.graphics,
    guide: typeof guide === 'boolean' ? guide : DEFAULT_SETTINGS.guide,
    scheme:
      scheme === 'mouse_steer' || scheme === 'mouse_freelook' ? scheme : DEFAULT_SETTINGS.scheme,
    keyboard: isResponsePercent(keyboard) ? keyboard : DEFAULT_SETTINGS.keyboard,
    mouse: isResponsePercent(mouse) ? mouse : DEFAULT_SETTINGS.mouse,
    freelook: isResponsePercent(freelook) ? freelook : DEFAULT_SETTINGS.freelook,
    muted: typeof muted === 'boolean' ? muted : DEFAULT_SETTINGS.muted,
    mix: isRecord(mix)
      ? {
          master: volume(mix.master, DEFAULT_MIX.master),
          drive: volume(mix.drive, DEFAULT_MIX.drive),
          traffic: volume(mix.traffic, DEFAULT_MIX.traffic),
          guidance: volume(mix.guidance, DEFAULT_MIX.guidance),
          radio: volume(mix.radio, DEFAULT_MIX.radio),
        }
      : DEFAULT_MIX,
  };
}
