import { expect, it } from 'vitest';
import { PASSENGER_TIERS } from '../src/dispatch/tiers';
import { fromCatalog, messages, textFor, type Message } from '../src/hud/messages';
import { parseDriverSettings } from '../src/shared/driver-settings';
import { VEHICLE_ECONOMY_CATALOG } from '../src/shared/progression';
import { SURFACES } from '../src/shared/surfaces';
import { UPGRADE_CATALOG } from '../src/shared/upgrades';

const ko = textFor('ko');
const en = textFor('en');

it('preserves message placeholders and falls back to the original for unknown content', () => {
  const tokens = (s: string) => s.match(/\{[a-z]+\}/gi)?.sort() ?? [];
  for (const key of Object.keys(messages) as Message[]) {
    expect(ko(key).trim(), key).not.toBe('');
    expect(en(key)).toBe(key);
    expect(tokens(ko(key)), key).toEqual(tokens(en(key)));
  }
  for (const t of [ko, en]) expect(fromCatalog(t, 'A future line.')).toBe('A future line.');
});

it('covers the complete set of passenger, garage and surface descriptions', () => {
  const lines = [
    ...Object.values(PASSENGER_TIERS).flatMap((p) => [
      ...p.pickupLines,
      ...Object.values(p.dropoffLines),
    ]),
    ...Object.values(VEHICLE_ECONOMY_CATALOG).map((v) => v.tagline),
    ...Object.values(UPGRADE_CATALOG).flatMap((slot) =>
      Object.values(slot).flatMap((p) => [p.label, p.perfNote, p.comfortNote]),
    ),
    ...Object.values(SURFACES).map((s) => s.label),
  ];
  for (const line of lines) {
    expect(fromCatalog(en, line)).toEqual(line);
    expect(fromCatalog(ko, line), line).toMatch(/[가-힣]/);
  }
});
it('uses Korean for new, legacy and invalid preferences while retaining other settings', () => {
  for (const language of [undefined, null, 'invalid', 0, 'ko'])
    expect(parseDriverSettings({ language, mouse: 135 })).toMatchObject({
      language: 'ko',
      mouse: 135,
    });
  expect(parseDriverSettings({ language: 'en' }).language).toBe('en');
});
