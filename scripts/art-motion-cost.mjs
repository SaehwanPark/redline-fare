import assert from 'node:assert/strict';
import { tsImport } from 'tsx/esm/api';

const { shadowFaces } = await tsImport('../dev/art/shadow-cost.ts', import.meta.url);

// The legacy ground plane contributed exactly two triangles. Rebuild the
// replacement for this pose. Hold all other geometry and draw calls fixed.
export function projectedCost(old, id, car, pose) {
  const faces = shadowFaces(id, car, pose);
  assert(Number.isInteger(faces) && faces >= 2 && faces <= 20);
  return old + faces - 2;
}

// The four cellAudit.next() calls run in the same animation frame.
// Renderer.info accumulates every submission until the next RAF.
export function projectedSequence(id, pose) {
  const { start, ticks } = pose;
  assert.equal(ticks.length, 4);
  let accumulated = 0;
  return {
    ...pose,
    ticks: ticks.map((tick) => {
      accumulated += projectedCost(0, id, start.car, tick.state);
      return { ...tick, triangles: tick.triangles + accumulated };
    }),
  };
}

// The road furniture stays in the draw list farther past the end of its
// fade. Measure that cost on both builds without touching the simulation.
export function streetCost(stages, expected, actual) {
  assert.equal(stages.length, 3);
  assert.deepEqual(stages[1], stages[2]);
  for (const [i, { full, bare, restored }] of stages.entries()) {
    const { calls, triangles } = i ? actual : expected;
    assert.deepEqual(full, { calls, triangles });
    assert.deepEqual(restored, full);
    assert.deepEqual(bare, stages[0].bare);
    assert(Number.isInteger(bare.calls) && bare.calls > 0 && bare.calls < calls);
    assert(Number.isInteger(bare.triangles) && bare.triangles > 0 && bare.triangles < triangles);
  }
  assert.deepEqual(actual, { ...expected, triangles: actual.triangles });
  const extra = actual.triangles - expected.triangles;
  assert(Number.isInteger(extra) && extra > 0 && extra <= 100000);
  return extra;
}
