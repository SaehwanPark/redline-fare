import assert from 'node:assert/strict';

export function visible(a, b) {
  assert.equal(a.name, b.name);
  assert.equal(a.distance, b.distance);
  assert(b.covered <= a.covered && b.covered + b.outside <= a.covered + a.outside, 'lost sight');
}
// Coordinates in the 480 px review image, mapped to native pixels. Use a
// trimmed range so that a single bright fleck cannot compensate for lost ink.
export const regions = {
  broad: [230, 70, 20, 40],
  merge: [368, 133, 70, 30],
  parkway: [155, 124, 90, 25],
  'old-city': [257, 108, 20, 24],
  S1: [208, 93, 65, 16],
  S2: [66, 109, 19, 12],
  S3: [215, 100, 57, 36],
  S4: [261, 121, 57, 36],
  S5: [224, 111, 31, 21],
  S6: [229, 97, 31, 25],
};
function contrast(rgb, [x, y, w, h]) {
  assert.equal(rgb.length, 1280 * 720 * 3);
  const l = [];
  for (let j = Math.floor((y * 8) / 3); j < ((y + h) * 8) / 3; j++)
    for (let i = Math.floor((x * 8) / 3); i < ((x + w) * 8) / 3; i++) {
      const k = 3 * (1280 * j + i);
      l.push((54 * rgb[k] + 183 * rgb[k + 1] + 19 * rgb[k + 2]) / 256);
    }
  l.sort((a, b) => a - b);
  return {
    range: l[Math.floor(l.length * 0.98)] - l[Math.floor(l.length * 0.02)],
    clipped: l.filter((v) => v >= 253).length / l.length,
  };
}

export function sightCheck(name, rect, baseline, frames, before, after) {
  assert(frames.length > 0 && frames.length === baseline.length);
  const onset = {};
  let farthest = 0,
    covered = 0,
    visiblePoints = 0;
  for (const [i, f] of frames.entries()) {
    const a = baseline[i];
    assert(f.tick === a.tick && f.speed === a.speed && a.targets.length === f.targets.length);
    for (const [j, t] of f.targets.entries()) {
      visible(a.targets[j], t);
      covered += t.covered;
      visiblePoints += 15 - t.outside - t.covered;
      if (t.covered + t.outside === 0) {
        farthest = Math.max(farthest, t.distance);
        const key = t.name.startsWith('line-') ? 'line' : t.name;
        onset[key] ??= { tick: f.tick, distance: t.distance };
      }
    }
  }
  assert(visiblePoints > 0);
  const a = contrast(before, rect),
    b = contrast(after, rect);
  const ok = b.range + 1 >= a.range * 0.9 && b.clipped <= a.clipped + 0.02;
  return { name, frames: frames.length, onset, farthest, covered, visiblePoints, a, b, ok };
}
