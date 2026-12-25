import assert from 'node:assert/strict';
import { lab, capture } from './lab';

const site = await lab();
try {
  for (const gl of [false, true])
    for (const night of [false, true]) {
      const en = night !== gl;
      const page = await site.open(gl, en, 800, { waitForFinish: true });
      const mountain = night;
      await page.keyboard.press(mountain ? 'h' : 'c');
      if (mountain) await page.locator('.mp-rule').selectOption('classic');
      else await page.locator('.ct-battle').click();
      await page
        .locator('select:has(option[value=late_night])')
        .selectOption(night ? 'late_night' : 'midday');
      await page.locator(mountain ? '.mp-go' : '.ct-go').click();
      await page.locator('.ct-duel-clock').waitFor();
      await page.evaluate(() =>
        window.driveStep({
          throttle: 1,
          brake: 0,
          steer: 0,
          handbrake: 0,
          mouseSteerNorm: 0,
          freelookYaw: 0,
          freelookPitch: 0,
          isDigitalSteer: true,
          gearShiftRequest: 0,
        }),
      );
      for (const width of [800, 1440, 1920]) {
        await page.setViewportSize({
          width,
          height: width === 800 ? 500 : width === 1440 ? 900 : 1080,
        });
        for (const clean of [false, true]) {
          await page.evaluate(
            ({ clean, hood }) => {
              const { judge, progress, route } = window.driveBattle;
              const { renderer, draw } = window.driveHooks;
              renderer.hoodView = hood;
              judge.reset();
              const a = progress[judge.leader]!,
                b = progress[judge.chaser]!;
              const end = route.to - route.from;
              a.distance = end - 8;
              b.distance = end - 20;
              a.finish = b.finish = -1;
              judge.advance(1, progress, false);
              b.distance = end;
              b.finish = 2;
              judge.advance(2, progress, !clean);
              if (!clean) {
                a.finish = 3;
                a.distance = end;
                judge.advance(3, progress, false);
              }
              draw(false);
            },
            { clean, hood: width === 1440 || (width === 800 && en) },
          );
          const banner = page.locator('.ct-banner');
          const text = await banner.innerText();
          assert.match(text, clean ? /승리 확정|Victory secured|Rival wins/ : /다음 역할|Next/);
          if (!clean)
            assert.match(await page.locator('.ct-duel-clock').innerText(), /접촉|Contact/);
          const data = await capture(
            page,
            '51b',
            [gl ? 'gl' : 'gpu', night ? 'night' : 'day', width, clean ? 'pass' : 'swap'].join('-'),
            ['.ct-duel-clock', '.ct-banner>div', '.ct-buttons', '.ct-speed,.mp-speed'],
          );
          assert(data.backend.endsWith(gl ? 'WebGL2' : 'WebGPU'));
          const [clock, notice, buttons] = data.boxes;
          assert(
            clock &&
              notice &&
              clock.right <= notice.left &&
              (!buttons || buttons.left >= notice.right),
            JSON.stringify(data),
          );
        }
      }
      console.log(gl, night, '6 samples');
      await page.close();
    }
} finally {
  await site.close();
}
