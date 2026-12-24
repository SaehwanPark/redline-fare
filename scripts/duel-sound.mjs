import assert from 'node:assert/strict';
import { evidence } from './competition-evidence.mjs';

const energy = (s, a = 0, b = s.levels.length) =>
  s.levels.slice(a, b).reduce((sum, n) => sum + n * n, 0);
const peakFrame = (s) => s.levels.indexOf(Math.max(...s.levels));
const delta = (s) => Math.max(...s.levels.slice(1).map((v, i) => Math.abs(v - s.levels[i]))) / 1e6;

evidence('duel-sound', (data) => {
  const base = data['webgpu-before'];
  assert.equal(Object.keys(data).length, 6);
  for (const renderer of ['webgpu', 'webgl2']) {
    for (const stage of ['before', 'after', 'missing']) {
      const r = data[renderer + '-' + stage],
        old = stage === 'before',
        missing = stage === 'missing';
      const { info, stats, cues, gear, stills, kerbs, nearest } = r;
      assert.equal(r.renderer, renderer);
      assert.equal(r.old, old);
      assert.equal(r.missing, missing);
      assert.deepEqual(r.errors, []);
      assert.equal(r.contacts, 0);
      for (const k of ['pathHash', 'padHash', 'pass', 'nearest', 'browser', 'calls'])
        assert.equal(r[k], base[k]);
      for (const k of ['gear', 'shown', 'kerbs', 'cues', 'distance', 'side', 'ranges'])
        assert.deepEqual(r[k], base[k]);
      assert.deepEqual(info.events, base.info.events);
      assert.equal(cues.length, 2194);
      assert.equal(info.frame, cues.length - 1);
      assert(nearZero(r.distance[nearest]) && nearest < r.pass);
      assert(r.calls > 0 && r.calls <= 100);
      assert.equal(r.voices, missing ? 11 : 15);
      assert.equal(info.contexts, 1);
      assert.equal(info.media, 1);
      assert.equal(info.tones, old ? 4 : 1);
      assert.equal(info.triggers, old || missing ? 0 : 1);
      assert.equal(info.loops + info.tones + info.triggers, r.voices);
      assert(info.starts.every((i) => i === 0));
      assert.deepEqual(
        r.requests.map((u) => u.split('/').at(-1)).sort(),
        old ? [] : ['kerb', 'shift', 'tyre', 'wake'].map((n) => 'circuit-' + n + '.ogg'),
      );
      assert.equal(gear.length, 9);
      assert.deepEqual(
        info.events.map((e) => e.frame),
        gear,
      );
      for (const { frame, tick, old, next } of info.events) {
        assert([2 * frame + 4, 2 * frame + 5].includes(tick));
        assert.equal(r.shown[frame - 1], old);
        assert(r.shown.slice(frame, frame + 3).includes(next));
      }
      assert.equal(stats.length, 8);
      for (const s of stats) assert.equal(s.levels.length, cues.length);
      for (const s of stats.slice(0, 2)) {
        assert(s.first >= 0 && s.first < 800 && s.peak > 0.1 && s.peak < 0.8);
        assert(s.step < 0.2 && delta(s) < 0.07);
        const db = 10 * Math.log10(energy(s) / energy(base.stats[0]));
        assert(Math.abs(db) < 1);
      }
      if (!missing) {
        assert.deepEqual(
          stills.map((s) => s.frame),
          [292, 294, 1189, 1551, 1962, 2022, 2040],
        );
        for (const { frame, tick, hash } of stills) {
          assert.equal(tick, frame * 2 + 6);
          assert.match(hash, /^[a-f0-9]{64}$/);
        }
        assert.equal(new Set(stills.map((s) => s.hash)).size, stills.length);
      }
      if (old || missing) {
        assert.deepEqual(info.shifts, []);
        assert(stats.slice(2).every((s) => s.first === -1 && s.peak === 0));
        continue;
      }
      const [, , shift, tyre, kl, kr, wl, wr] = stats;
      assert.deepEqual(info.shifts, gear);
      assert.equal(shift.first - gear[0] * 800, 192);
      for (const e of info.events) {
        const level = shift.levels[e.frame];
        assert(Math.abs(level - (e.next > e.old ? 19402 : 15341)) < 60);
        assert.equal(shift.levels[e.frame - 1], 0);
      }
      assert.equal(Math.floor(tyre.first / 800), cues.indexOf('scrub'));
      const peak = peakFrame(tyre);
      assert(cues.slice(peak - 1, peak + 1).includes('lock'));
      assert(tyre.levels[cues.indexOf('lock')] > tyre.levels[cues.indexOf('lock') - 1]);
      assert.equal(Math.floor(kl.first / 800), kerbs.findIndex(Boolean));
      assert(kerbs.filter(Boolean).every((w) => (w & 10) === 0));
      assert(energy(kl) > energy(kr) * 4);
      const wake = peakFrame(wl);
      assert(r.side[wake] < 0 && Math.abs(r.distance[wake]) < 1500 && wake < nearest);
      assert(energy(wl, wake - 10, nearest + 10) > 4 * energy(wr, wake - 10, nearest + 10));
      assert(energy(wl, nearest - 5, nearest + 5) > 0);
      console.log(
        renderer,
        'gear / scrub / kerb / approach / beside',
        gear[0],
        Math.floor(tyre.first / 800),
        Math.floor(kl.first / 800),
        wake,
        nearest,
        'peak / step / frame RMS change',
        ...['peak', 'step'].map((k) => Math.max(...stats.slice(0, 2).map((s) => s[k])).toFixed(4)),
        Math.max(...stats.slice(0, 2).map(delta)).toFixed(4),
      );
    }
  }
});
function nearZero(cm) {
  return Math.abs(cm) < 50;
}
