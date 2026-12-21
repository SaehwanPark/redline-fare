import type { Page } from 'playwright';

// Exercise the browser event path with a virtual standard pad. Never install
// this on public pages or through any production entry point.
export async function installPad(page: Page) {
  await page.addInitScript(() => {
    const pad = {
      mapping: 'standard',
      connected: true,
      axes: [0, 0],
      buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })),
    };
    Object.defineProperty(navigator, 'getGamepads', { value: Array.of.bind(null, pad) });
  });
  const hold = async (button: number, value: number) => {
    await page.evaluate(
      async ({ button, value }) => {
        const b = navigator.getGamepads()[0]!.buttons[button]!;
        Object.assign(b, { pressed: value > 0, value });
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
      },
      { button, value },
    );
  };
  async function tap(button: number) {
    await hold(button, 1);
    await hold(button, 0);
  }
  return { tap, hold };
}
