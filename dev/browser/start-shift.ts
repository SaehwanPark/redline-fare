import type { Frame, Page } from 'playwright';

/** Enter through the production title. Replays may have a frozen RAF until
 * the very first driving tick, so use DOM polling rather than actionability. */
export async function startShift(surface: Page | Frame) {
  await surface.locator('.title-drive').waitFor({ state: 'attached' });
  await surface.locator('.title-drive').press('Enter');
  await surface.locator('.hud-call-card').waitFor({ state: 'attached' });
}

export async function quickControls(surface: Page | Frame) {
  await surface.getByRole('button', { name: 'Quick controls', exact: true }).click();
}
