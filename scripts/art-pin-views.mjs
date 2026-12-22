import assert from 'node:assert/strict';
import { backends, file, read } from './art-camera-views.mjs';

const variants = ['default', 'wide', 'far', 'velocity'];
export function capturePins(root) {
  return ['camera', 'camera-webgl2'].map((dir) => {
    const pins = variants.map((variant) => {
      const prefix = 'old-city-' + variant;
      const rows = read(root, dir, prefix + '.pins.json');
      for (const p of rows)
        assert.equal(p.sha, file(root, dir, prefix + '-pin-' + p.tick + '.png'));
      return rows;
    });
    const { chrome, build } = read(root, dir, 'browser.json');
    const summary = read(root, dir, 'summary.json');
    const samples = summary.map(({ scene, variant }) =>
      read(root, dir, scene + '-' + variant + '.json'),
    );
    return { chrome, build, pins, summary, samples };
  });
}

export function checkPin(p, billboard) {
  assert.equal(p.rgb.length, 5);
  assert(billboard.side >= 16 && billboard.x >= 0 && billboard.y >= 0);
  assert(billboard.x + billboard.side < 1280 && billboard.y + billboard.side < 720);
  assert.equal(p.clip.x, Math.floor(billboard.x));
  assert.equal(p.clip.y, Math.floor(billboard.y));
  const luma = p.rgb.map(([r, g, b]) => (54 * r + 183 * g + 19 * b) / 256);
  assert.equal(p.contrast, Math.min(luma[0], luma[1]) - luma[2]);
  assert.equal(p.blue, Math.min(...p.rgb.slice(3).map(([r, g, b]) => Math.min(g - r, b - r))));
  assert(p.contrast >= 75 && p.blue >= 24);
}

export function verifyPins(recorded, comparisons) {
  assert.equal(recorded.length, comparisons.length);
  let lowest = Infinity,
    blue = Infinity;
  for (const [k, pair] of recorded.entries()) {
    const { view, expected, label } = comparisons[k];
    assert.equal(pair.length, 2);
    for (const [index, run] of pair.entries()) {
      assert.deepEqual(run.summary, expected);
      assert.equal(run.samples.length, 16);
      const backend = backends[index];
      const state = view.results['old-city-' + backend];
      for (const [j, frames] of run.samples.entries()) {
        const { scene, variant } = expected[j];
        assert.equal(frames.length, 25);
        const id = variants.indexOf(variant);
        assert(id >= 0);
        const pins = run.pins[id];
        assert.equal(pins.length, 25);
        for (const [n, s] of frames.entries()) {
          assert(
            s.backend.toLowerCase().endsWith(backend) &&
              s.scale === 1 &&
              !s.impacts &&
              s.peakCalls <= 100,
          );
          const baseline = recorded[0][0].samples[j][n];
          for (const f of ['frame', 'tick', 'x', 'z', 'yaw', 'speedKmh', 'phase', 'stage'])
            assert.equal(s[f], baseline[f]);
          assert.deepEqual(s.projection, pair[0].samples[j][n].projection);
          if (scene === 'merge') assert(s.projection.markers.some((m) => m.status === 'clear'));
          if (scene !== 'old-city') continue;
          assert.equal(s.phase, 'to_pickup');
          const p = pins[n],
            billboard = s.projection.pin;
          assert.equal(p.tick, s.tick);
          checkPin(p, billboard);
          lowest = Math.min(lowest, p.contrast);
          blue = Math.min(blue, p.blue);
        }
      }
      assert.equal(run.chrome, state.chrome);
      assert.deepEqual(run.build, view.build);
      console.log(
        backend,
        label,
        run.summary.filter((s) => s.scene === 'old-city').map((s) => s.hiddenStop),
        '100 pins',
      );
    }
  }
  console.log('minimum symbol contrast, cyan separation', lowest, blue);
}
