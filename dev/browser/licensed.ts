import type { Page } from 'playwright';
import { createInitialProgression } from '../../src/shared/progression';
import { SAVE_KEY } from '../../src/progression-store';
export const issued = { ...createInitialProgression(), license: 'issued' as const };
// Existing shift regressions start after issuance. Never replace an imported or malformed save.
export async function useLicense(page: Page) {
  await page.addInitScript(
    ({ key, json }) => {
      if (location.protocol.startsWith('http') && localStorage.getItem(key) === null)
        localStorage.setItem(key, json);
    },
    { key: SAVE_KEY, json: JSON.stringify(issued) },
  );
}
