// Obscure the whole nose in the same calibrated side view, including fixed
// raised headlamps on a legacy rival. Identification must survive that cue.
import { chromium } from 'playwright';
import { join } from 'node:path';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { boards } from '../boards';
const root = process.env.DRIVE_VIEWS_DIR;
assert(root);
const dest = join(root, 'concealed');
mkdirSync(dest, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage();
  const rows = [];
  for (const [i, label] of ['final/live', 'skyline/skycrest', 'hatch/trueno'].entries()) {
    for (const [j, view] of ['side', 'back'].entries()) {
      const file = join(root, label, view + '.jpg');
      const data = readFileSync(file).toString('base64');
      const out = await page.evaluate(
        async ({ data, view }) => {
          const photo = new Image();
          photo.src = 'data:image/jpeg;base64,' + data;
          await photo.decode();
          const canvas = document.createElement('canvas');
          canvas.width = photo.width;
          canvas.height = photo.height;
          const ctx = canvas.getContext('2d')!;
          ctx.drawImage(photo, 0, 0);
          ctx.fillStyle = '#858585';
          if (view === 'side') ctx.fillRect(0, 0, 472, 900);
          else ctx.fillRect(886, 0, 554, 900);
          return canvas.toDataURL('image/jpeg', 0.96).split(',')[1]!;
        },
        { data, view },
      );
      const path = join(dest, i + '-' + view + '.jpg');
      writeFileSync(path, Buffer.from(out, 'base64'));
      if (i)
        rows.push({
          refs: (j === 0 ? [1, 6] : [0, 3]) as [number, number],
          samples: [join(dest, '0-' + view + '.jpg'), path] as [string, string],
        });
    }
  }
  await boards(join(dest, 'comparison'), rows);
} finally {
  await browser.close();
}
