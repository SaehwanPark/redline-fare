import { expect, it } from 'vitest';
import { SettingsStore, SETTINGS_KEY } from '../src/settings-store';
import { DEFAULT_SETTINGS, parseDriverSettings } from '../src/shared/driver-settings';

it('preserves silence and independent device choices across sessions', () => {
  const entries = new Map<string, string>();
  const storage = () => ({
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => entries.set(key, value),
  });
  const settings = new SettingsStore(storage);
  expect(settings.current).toEqual(DEFAULT_SETTINGS);
  const next = {
    ...DEFAULT_SETTINGS,
    graphics: 'performance',
    muted: true,
    keyboard: 50,
    mouse: 150,
    freelook: 70,
    scheme: 'mouse_steer',
    guide: false,
    mix: { ...DEFAULT_SETTINGS.mix, radio: 0 },
  } as const;
  settings.save(next);
  expect(Array.from(entries.keys())).toEqual([SETTINGS_KEY]);
  expect(new SettingsStore(storage).current).toEqual(next);
});

it('rejects invalid slider values without losing valid fields or changing defaults', () => {
  expect(
    parseDriverSettings({
      graphics: 'ultra',
      scheme: 42,
      keyboard: 200,
      mouse: -1,
      freelook: 50.1,
      guide: 0,
      muted: true,
      mix: { master: 0, drive: '0.5', guidance: -1, traffic: NaN, radio: Infinity },
    }),
  ).toEqual({ ...DEFAULT_SETTINGS, muted: true, mix: { ...DEFAULT_SETTINGS.mix, master: 0 } });
  expect(parseDriverSettings([])).toEqual(DEFAULT_SETTINGS);
});

it('keeps session settings when browser storage is blocked and retries on a new change', () => {
  let saved: string | null = null;
  let blocked = true;
  const store = new SettingsStore(() => {
    if (blocked) throw new Error('blocked');
    return {
      getItem: (k: string) => (k === SETTINGS_KEY ? saved : null),
      setItem: (_k: string, v: string) => {
        saved = v;
      },
    };
  });
  store.save({ ...DEFAULT_SETTINGS, guide: false });
  expect(store.temporary).toBe(true);
  expect(store.current.guide).toBe(false);
  blocked = false;
  store.save(DEFAULT_SETTINGS);
  expect(store.temporary).toBe(false);
});

it('preserves the old mouse gain and leaves more room for precise steering on new devices', () => {
  expect(parseDriverSettings({ mouse: 100 }).mouse).toBe(100);
  expect(parseDriverSettings({}).mouse).toBe(75);
});

it('restores individual assist defaults from legacy or partially invalid settings', () => {
  const assists = { response: 50, countersteer: 0, stability: 0 };
  expect(parseDriverSettings({ mouse: 100 })).toEqual({ ...DEFAULT_SETTINGS, mouse: 100 });
  expect(parseDriverSettings({ assists }).assists).toEqual(assists);
  expect(
    parseDriverSettings({ assists: { response: 151, countersteer: 0, stability: -1 } }).assists,
  ).toEqual({ response: 100, countersteer: 0, stability: 100 });
});

it('carries over old preferences and gives current settings priority', () => {
  const entries = new Map([['philly-fare:settings:v1', '{"muted":true}']]);
  const storage = () => ({
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => entries.set(key, value),
  });
  const settings = new SettingsStore(storage);
  expect(settings.current.muted).toBe(true);
  expect(entries.get(SETTINGS_KEY)).toBe(entries.get('philly-fare:settings:v1'));
  settings.save(DEFAULT_SETTINGS);
  expect(new SettingsStore(storage).current).toEqual(DEFAULT_SETTINGS);
});

it('waits only after explicit opt-in, and clears the choice on reset', () => {
  for (const waitForFinish of [undefined, null, 1, 'true', false, {}])
    expect(parseDriverSettings({ waitForFinish }).waitForFinish).toBe(false);
  let saved = '{"guide":false}';
  const storage = () => ({
    getItem: () => saved,
    setItem: (_key: string, value: string) => {
      saved = value;
    },
  });
  const first = new SettingsStore(storage);
  expect(first.current.waitForFinish).toBe(false);
  first.save({ ...first.current, waitForFinish: true });
  const second = new SettingsStore(storage);
  expect(second.current).toMatchObject({ guide: false, waitForFinish: true });
  second.save(DEFAULT_SETTINGS);
  expect(new SettingsStore(storage).current.waitForFinish).toBe(false);
});
