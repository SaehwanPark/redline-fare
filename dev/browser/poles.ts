import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { checkChrome, start } from './quality-run';
import { captureFrame, encodeVideo } from './quality-video';

const stills = process.argv.includes('--stills');
await checkChrome('poles', async (page, url, backend, base) => {
  await start(page, url);
  const rows = [];
  const probes = [];
  for (const dark of [false, true])
    for (const id of ['signal_ns_3_4_0_r', 'lamp_637']) {
      await page.evaluate(
        ({ id, dark }) => {
          window.stagePole(id, dark);
          window.replayKeys(Array(80).fill(''));
        },
        { id, dark },
      );
      const scene = [];
      for (let frame = 0; frame < 36; frame++) {
        const r = await page.evaluate((frame) => {
          if (frame === 5) window.strikePole();
          if (frame === 20) {
            window.watchPole(true);
            window.replayKeys(Array(110).fill(''));
          }
          if (frame === 24) window.watchPole(false);
          if (frame === 29) {
            window.replayKeys(Array(24).fill(''));
            window.watchPole(true);
          }
          window.replayKeys(['', '']);
          return window.readPole();
        }, frame);
        if (!stills) await captureFrame(page, base, rows.length);
        else if ([0, 8, 10, 12, 16, 23, 26, 35].includes(frame)) {
          await page.screenshot({
            path: base + '-' + id + (dark ? '-night' : '-day') + '-' + frame + '.png',
          });
        }
        if ([0, 23, 35].includes(frame)) {
          const shadow = await page.evaluate(() => window.mastShadow());
          probes.push({ id, dark, frame, tick: r.tick, ...shadow });
          writeFileSync(base + '.shadows.json', JSON.stringify(probes, null, 2));
        }
        rows.push(r);
        scene.push(r);
      }
      writeFileSync(base + '.json', JSON.stringify(rows, null, 2));
      const first = scene[0]!,
        held = scene[23]!,
        last = scene.at(-1)!;
      console.log({
        backend,
        dark,
        id,
        hits: held.hits,
        sounds: held.sounds,
        pulses: held.pulses,
        cameraKick: held.cameraKick,
        tilt: held.upright,
        missing: held.missing,
        degenerate: held.degenerate,
        peak: last.peak,
        restored: last.upright,
      });
      for (const r of scene) {
        assert(r.backend.endsWith(backend) && r.peak <= 100);
        assert.equal(r.lights, r.signs);
        assert.equal(r.colliders, 2);
        if (!r.away) assert.equal(r.enabled, !r.broken);
        assert.equal(r.missing, Number(id.startsWith('signal') && r.upright !== null && r.broken));
        assert.equal(r.night > 0.8, dark);
        if (id.startsWith('lamp')) {
          if (!r.away) assert.equal(r.lampParts, r.broken ? 0 : 4);
          assert.equal(r.degenerate > 0, r.broken);
        }
      }
      const [before, down, restored] = probes.slice(-3).map((p) => p.isolated);
      assert(before && down && restored);
      for (const probe of [before, down, restored]) assert(probe.cast && probe.pixels > 10);
      assert(Math.hypot(before.x - down.x, before.y - down.y) > 50);
      assert(Math.hypot(before.x - restored.x, before.y - restored.y) < 25);
      if (!dark) assert(probes.slice(-3).every((p) => p.pixels > 10));
      assert(!first.broken && first.upright === 1);
      assert(held.broken && held.upright !== null && held.upright < 0.8);
      assert(scene.some((r) => r.upright !== null && r.upright < 1 && r.upright > held.upright!));
      assert(scene.some((r) => r.broken && r.distance < -3));
      assert.equal(last.hits, 1);
      assert.equal(last.sounds, 1);
      assert.equal(last.pulses, 1);
      assert(last.cameraKick > 0.02 && last.cameraKick < 0.18);
      assert(!last.broken && last.upright === 1);
      assert.deepEqual(last.attachments, first.attachments);
      assert.equal(last.degenerate, 0);
      if (id.startsWith('lamp')) {
        assert.deepEqual(
          held.attachments,
          first.attachments.map((n) => n - 1),
        );
        assert(held.degenerate > 0);
      }
    }
  if (!stills) encodeVideo(base, 10);
});
