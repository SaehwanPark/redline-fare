import { expect, it } from 'vitest';
import { PHILLY_GRAPH as graph, PHILLY_WORLD_LAYOUT as layout } from '../src/data/philly-city';

function overRiver(x: number, z: number) {
  return layout.waterZones!.some((r) => {
    const dx = x - r.x,
      dz = z - r.z;
    const c = Math.cos(r.yawRad),
      s = Math.sin(r.yawRad);
    return Math.abs(dx * c - dz * s) < r.halfWidthX && Math.abs(dx * s + dz * c) < r.halfLengthZ;
  });
}

it('keeps the three river crossing signals next to their stop lines on concrete supports', () => {
  const { signals, borders } = layout.street!;
  const onBridge = signals.filter((s) => overRiver(s.centerX, s.centerZ));
  expect(onBridge.map((s) => graph.edges[s.edgeIndex]!.id).sort()).toEqual([
    'ew_0_2_0_f',
    'ew_0_2_1_r',
    'i676_ramp_w_0_f',
  ]);
  for (const mast of onBridge) {
    const edge = graph.edges[mast.edgeIndex]!;
    const id = edge.id;
    const back = (edge.endX - mast.centerX) * edge.dirX + (edge.endZ - mast.centerZ) * edge.dirZ;
    expect(back, id).toBeGreaterThanOrEqual(0);
    expect(back, id).toBeLessThanOrEqual(2);
    const pad = borders.props.find(({ center: [x, , z], size, yaw }) => {
      const dx = mast.centerX - x,
        dz = mast.centerZ - z;
      return (
        yaw === edge.yawRad &&
        Math.abs(dx * edge.rightX + dz * edge.rightZ) + mast.halfWidthX <= size[0] / 2 &&
        Math.abs(dx * edge.dirX + dz * edge.dirZ) + mast.halfLengthZ <= size[2] / 2
      );
    });
    expect(pad, id).toBeDefined();
    const [x, , z] = pad!.center;
    const lateral = (x - edge.endX) * edge.rightX + (z - edge.endZ) * edge.rightZ;
    // The inner edge of the support must meet the bridge deck.
    expect(lateral - pad!.size[0] / 2).toBeCloseTo(edge.roadHalfWidthM, 5);
  }
});

it('keeps furniture clear of drive lanes, stops and open water', () => {
  const { trees, benches, lamps, flags } = layout.street!;
  for (const list of [trees, benches, lamps, flags]) expect(list.length).toBeGreaterThan(0);
  for (const {
    center: [x, , z],
  } of [...trees, ...benches, ...lamps]) {
    expect(overRiver(x, z)).toBe(false);
  }
  const signals = layout.street!.signals;
  expect(signals.length).toBe(
    graph.nodes.reduce((n, node) => n + (node.hasSignal ? node.incomingEdgeIndices.length : 0), 0),
  );
  expect(new Set(signals.map((s) => s.edgeIndex)).size).toBe(signals.length);
  const conflicts: string[] = [];
  for (const {
    center: [x, , z],
  } of [
    ...trees,
    ...benches,
    ...lamps,
    ...signals.map((s) => ({ center: [s.centerX, 0, s.centerZ] as const })),
  ]) {
    for (const edge of graph.edges) {
      const dx = x - edge.startX,
        dz = z - edge.startZ;
      const along = dx * edge.dirX + dz * edge.dirZ;
      if (
        along >= -edge.setbackM &&
        along <= edge.lengthM + edge.setbackM &&
        Math.abs(dx * edge.rightX + dz * edge.rightZ) < edge.roadHalfWidthM + 0.6
      )
        conflicts.push(edge.id);
    }
    for (const stop of graph.curbAnchors) {
      const dx = x - stop.pos.x,
        dz = z - stop.pos.z;
      if (
        Math.abs(dx * stop.dirX + dz * stop.dirZ) < stop.lengthM / 2 + 4 &&
        Math.abs(dx * stop.rightX + dz * stop.rightZ) < stop.widthM / 2 + 2
      )
        conflicts.push(stop.id);
    }
  }
  expect(conflicts).toEqual([]);
});

it('indexes each physical street fixture once per overlapping chunk, excluding flags and pass-through landmarks', () => {
  const { trees, lamps, benches, obstacles } = layout.street!;
  expect(obstacles.length).toBe(
    trees.length + lamps.length + benches.length + layout.street!.signals.length,
  );
  const fixtures = new Set(layout.walls.filter((w) => w.fixture));
  expect(obstacles.every((item) => fixtures.has(item))).toBe(true);
  const walls = new Set<number>(),
    curbs = new Set<number>();
  for (const chunk of layout.chunks!) {
    expect(new Set(chunk.wallIndices).size).toBe(chunk.wallIndices.length);
    expect(new Set(chunk.curbIndices).size).toBe(chunk.curbIndices.length);
    for (const i of chunk.wallIndices) walls.add(i);
    for (const i of chunk.curbIndices) curbs.add(i);
  }
  expect(walls.size).toBe(layout.walls.length);
  expect(curbs.size).toBe(layout.curbs.length);
  expect(
    layout
      .landmarks!.filter((l) => !l.hasCollider)
      .map((l) => l.kind)
      .sort(),
  ).toEqual(['boathouse_row', 'chinatown_gate']);
});

it('fits every highway rail to the same slab and cap the driver sees', () => {
  const { props, rails } = layout.street!.borders;
  const solids = layout.walls.filter((w) => w.fixture === 'rail');
  expect(solids.length).toBeGreaterThan(0);
  expect(solids).toEqual(rails);
  const panels = props.filter((p) => p.size[0] === 0.45);
  for (const rail of rails) {
    const parts = panels.filter(
      ({ center: [x, , z], yaw }) =>
        x === rail.centerX && z === rail.centerZ && yaw === rail.yawRad,
    );
    expect(parts).toHaveLength(2);
    let top = 0;
    for (const part of parts) {
      expect(part.size[0]).toBe(2 * rail.halfWidthX);
      expect(part.size[2]).toBe(2 * rail.halfLengthZ);
      expect(part.center[1] - part.size[1] / 2).toBeCloseTo(top, 6);
      top += part.size[1];
    }
    expect(top).toBeCloseTo(rail.heightM, 6);
  }
});
