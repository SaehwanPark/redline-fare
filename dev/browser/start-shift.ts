import type { Frame, Page } from 'playwright';

/** Enter through the production title. Replays may have a frozen RAF until
 * the very first driving tick, so use DOM polling rather than actionability. */
export async function openCity(surface: Page | Frame) {
  // Reference ZIPs up to 1.73.0 launch from the first screen.
  const entry = surface.locator('.title-city,.title-drive');
  await entry.evaluate((button: HTMLButtonElement) => {
    if (button.matches('.title-city')) button.click();
  });
}
export async function clickDrive(surface: Page | Frame) {
  await openCity(surface);
  await surface.locator('.title-drive').evaluate((button: HTMLButtonElement) => button.click());
}
export async function startShift(surface: Page | Frame) {
  await openCity(surface);
  await surface.locator('.title-drive').press('Enter');
  await surface.locator('.hud-call-card').waitFor({ state: 'attached' });
}

export async function quickControls(surface: Page | Frame) {
  await surface.getByRole('button', { name: 'Quick controls', exact: true }).click();
}
