import type { Page } from 'playwright';
import { SETTINGS_KEY } from '../../src/settings-store';

/** Run the original English accessibility assertions with a saved preference. */
export async function useEnglish(page: Page) {
  await page.addInitScript((key) => {
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ language: 'en' }));
  }, SETTINGS_KEY);
}
