import { DEFAULT_MIX, type AudioMix } from './audio-mix';

export const CONTROL_SCHEMES = ['keyboard', 'mouse_steer', 'mouse_freelook'] as const;
export type ControlScheme = (typeof CONTROL_SCHEMES)[number];
export type GraphicsPreset = 'adaptive' | 'performance' | 'quality';

export interface DriverAssists {
  readonly response: number;
  readonly countersteer: number;
  readonly stability: number;
}
export const STOCK_ASSISTS: DriverAssists = { response: 100, countersteer: 100, stability: 100 };

export type Language = 'ko' | 'en';
export interface DriverSettings {
  readonly language: Language;
  readonly assists: DriverAssists;
  readonly graphics: GraphicsPreset;
  readonly guide: boolean;
  readonly waitForFinish: boolean;
  readonly scheme: ControlScheme;
  /** Percent of the stock control response. Does not change the chassis. */
  readonly keyboard: number;
  readonly mouse: number;
  readonly freelook: number;
  readonly muted: boolean;
  readonly mix: Readonly<AudioMix>;
}

export const DEFAULT_SETTINGS: DriverSettings = {
  language: 'ko',
  assists: STOCK_ASSISTS,
  graphics: 'adaptive',
  guide: true,
  waitForFinish: false,
  scheme: 'keyboard',
  keyboard: 100,
  mouse: 75,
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

function isAssistLevel(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100;
}
export function isDriverAssists(value: unknown): value is DriverAssists {
  return (
    isRecord(value) &&
    isResponsePercent(value.response) &&
    isAssistLevel(value.countersteer) &&
    isAssistLevel(value.stability)
  );
}

function volume(value: unknown, fallback: number) {
  return typeof value === 'number' && value >= 0 && value <= 1 ? value : fallback;
}

/** Validate each preference independently. A corrupt slider must not unmute a driver. */
export function parseDriverSettings(data: unknown): DriverSettings {
  if (!isRecord(data)) return DEFAULT_SETTINGS;
  const { graphics, guide, scheme, keyboard, mouse, freelook, muted, mix } = data;
  const assists = isRecord(data.assists) ? data.assists : undefined;
  return {
    waitForFinish: data.waitForFinish === true,
    language: data.language === 'en' ? 'en' : 'ko',
    assists: {
      response: isResponsePercent(assists?.response) ? assists.response : STOCK_ASSISTS.response,
      countersteer: isAssistLevel(assists?.countersteer)
        ? assists.countersteer
        : STOCK_ASSISTS.countersteer,
      stability: isAssistLevel(assists?.stability) ? assists.stability : STOCK_ASSISTS.stability,
    },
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
