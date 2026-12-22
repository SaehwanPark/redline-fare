import assert from 'node:assert/strict';
import { file, read } from './art-camera-views.mjs';

export function controls(dir, key, folder = 'still') {
  const held = ['', '-80'].map((suffix) => {
    const shot = 'S2-' + key + suffix;
    const input = read(dir, folder + '/drs-1', shot + '.trace.json');
    assert.deepEqual(input, read(dir, 'check/drs-1', shot + '.trace.json'));
    const image = file(dir, folder + '/drs-1', shot + '.png');
    assert.equal(image, file(dir, 'check/drs-1', shot + '.png'));
    return { image, input, frame: read(dir, folder + '/drs-1', shot + '.hold.json') };
  });
  return {
    held,
    idle: read(dir, 'idle', key + '.json'),
    settings: read(dir, 'settings', key + '.json'),
  };
}

export function verifyHold(frame, key, j) {
  assert(frame.backend.toLowerCase().endsWith(key));
  assert.deepEqual([frame.width, frame.height], j ? [1024, 576] : [1280, 720]);
  assert.equal(frame.rows.length, 120);
  for (const [n, r] of frame.rows.entries()) {
    assert.equal(r.index, n);
    assert(!r.changed && r.peak >= 0 && r.peak < 8 && r.sum >= r.peak);
  }
}

export function verifyControls(run, key, live) {
  const chrome = live.results['broad-webgpu'].chrome;
  const { settings, idle } = run;
  for (const result of [settings, idle]) assert.deepEqual(result.errors, []);
  assert.equal(run.held.length, 2);
  for (const [j, { input, image, frame }] of run.held.entries()) {
    assert.deepEqual(input.build, live.build);
    assert.equal(input.state.chrome, chrome);
    assert.equal(input.state.input, live.results['S2-' + key].input);
    assert.equal(input.state.trajectory, live.results['S2-' + key].trajectory);
    assert.equal(input.state.scenario.scale, j ? 0.8 : 1);
    if (j === 0) assert.equal(image, live.results['S2-' + key].image);
    verifyHold(frame, key, j);
  }
  assert.equal(idle.backend, key);
  assert.equal(settings.browser, chrome);
  assert.equal(idle.version, chrome);
  for (const [k, v] of [settings.quality, settings.performance, settings.restored].entries()) {
    assert.deepEqual([v.width, v.height], k === 1 ? [768, 432] : [960, 540]);
    assert.deepEqual([v.hudWidth, v.hudHeight], [960, 540]);
    assert(v.drawCalls > 0 && v.drawCalls <= 100);
  }
  for (const s of settings.steering) assert(s.fast.initial > s.slow.initial);
  assert(idle.unchanged && idle.reduced.frames === 120 && idle.pause.frames === 120);
  for (const s of [idle.reduced, idle.resized, idle.modal, idle.controls, idle.pause])
    assert(s.frames > 0 && !s.draws && !s.updates);
  for (const s of [idle.animated, idle.closed, idle.resumed])
    assert(s.updates === s.frames && s.peak <= 100 && s.peak > 0);
}
