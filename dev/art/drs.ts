import type { Page } from 'playwright';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import type {} from './drs-probe';

export async function inspectDrs(page: Page, base: string, scale: number, circuit: boolean) {
  const space = await page.evaluate(() => window.artCoverage());
  assert.equal(space.width, 1280 * scale);
  assert.equal(space.height, 720 * scale);
  const selectors = circuit
    ? ['.ct-clock', '.ct-mini', '.ct-speed', '.ct-buttons']
    : ['.hud-speed', '.hud-nav-banner', '.hud-minimap', '.hud-street'];
  const boxes = await page.evaluate((selectors) => {
    const canvas = document.querySelector<HTMLCanvasElement>('#canvas-root canvas')!;
    canvas.style.visibility = 'hidden';
    return selectors.map((selector) => {
      const el = document.querySelector(selector)!;
      const { x, y, width, height } = el.getBoundingClientRect();
      const { font, color, lineHeight, letterSpacing } = getComputedStyle(el);
      return {
        selector,
        x,
        y,
        width,
        height,
        font,
        color,
        lineHeight,
        letterSpacing,
        text: el.textContent,
      };
    });
  }, selectors);
  for (const b of boxes)
    assert(
      b.width > 0 &&
        b.height > 0 &&
        b.x >= 0 &&
        b.y >= 0 &&
        b.x + b.width <= 1280 &&
        b.y + b.height <= 720,
    );
  const hud = await page.screenshot({ path: base + '-hud.png' });
  const digest = createHash('sha256').update(hud).digest('hex');
  writeFileSync(base + '.drs.json', JSON.stringify({ ...space, boxes, digest }));
}
