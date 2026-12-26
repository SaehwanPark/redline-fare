import type { Page } from 'playwright';
import assert from 'node:assert/strict';

declare global {
  interface Window {
    blankPlates: number;
  }
}

// Suppress the inscription at creation, including on rival cars. A fixed
// screen-space box would miss a plate under pitch, steering and braking.
export async function blankPlates(page: Page) {
  await page.addInitScript(() => {
    window.blankPlates = 0;
    const draw = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (label, x, y, width) {
      if (this.canvas.width === 256 && this.canvas.height === 88) {
        this.fillStyle = '#858585';
        this.fillRect(0, 0, 256, 88);
        window.blankPlates++;
        return;
      }
      draw.call(this, label, x, y, width);
    };
  });
}
export async function hideLabels(page: Page) {
  const plates = await page.evaluate(() => {
    const canvas = (window.zipRenderer ?? window.zipSession!.renderer).getDomElement();
    canvas.classList.add('av-only');
    return window.blankPlates;
  });
  assert(plates > 0, 'Did not intercept a plate');
  await page.addStyleTag({
    content:
      'body *{visibility:hidden!important}body canvas.av-only{visibility:visible!important}body{background:black!important}',
  });
  return plates;
}
