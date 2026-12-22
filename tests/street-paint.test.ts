import { holeGeometry } from '../src/renderer/street-damage';
import { expect, it } from 'vitest';
import { PHILLY_GRAPH as graph, PHILLY_WORLD_LAYOUT as layout } from '../src/data/philly-city';
import { streets, type Placement } from '../src/shared/street-border';
import { throughNodes, lanePaint } from '../src/shared/street-paint';
import { roadGeometry } from '../src/renderer/road-deck';
import { railGeometry, tracks, gauge } from '../src/renderer/embedded-track';
import { laneStamps, paintGeometry } from '../src/renderer/paint-film';
import { streetDepth } from '../src/renderer/street-depth';
import { AlwaysDepth, Mesh, MeshBasicMaterial } from 'three';

const edges = streets(graph);
const rails = edges.filter((e) => e.surface === 'trolley_rail');

it('puts the driving surface on the wheel contact plane and orders only its raster depth', () => {
  const street = layout.street!;
  for (const geo of [
    roadGeometry(graph, true, throughNodes(graph, edges)),
    railGeometry(rails),
    paintGeometry(street.borders.paint, rails),
    paintGeometry(laneStamps(street.lanes), rails),
    holeGeometry(layout.potholes!),
  ]) {
    geo.computeBoundingBox();
    expect(geo.boundingBox!.min.y).toBe(0);
    expect(geo.boundingBox!.max.y).toBe(0);
    geo.dispose();
  }
  const tile = new Mesh(undefined, new MeshBasicMaterial());
  let last = -1;
  for (const layer of [
    'pothole',
    'markings',
    'lane',
    'rails',
    'setts',
    'asphalt',
    'ground',
  ] as const) {
    streetDepth(tile, layer);
    expect(tile.renderOrder).toBeLessThan(last);
    expect(tile.material.depthFunc).toBe(AlwaysDepth);
    expect(tile.material.depthWrite && tile.material.depthTest).toBe(true);
    last = tile.renderOrder;
  }
  tile.geometry.dispose();
  tile.material.dispose();
});

it('joins the same lane across an unmarked subdivision but never a light, a bend or a width change', () => {
  const n = graph.nodes.find((n) => n.x === 0 && n.z === 315)!;
  const roads = edges.filter((e) => e.fromNodeIndex === n.index || e.toNodeIndex === n.index);
  const classified = throughNodes(graph, edges);
  expect(classified.size).toBe(135);
  expect(classified.has(n.index)).toBe(true);
  expect([...classified].some((k) => graph.nodes[k]!.hasSignal)).toBe(false);
  expect(
    throughNodes(
      { ...graph, nodes: graph.nodes.map((p) => (p === n ? { ...p, hasSignal: true } : p)) },
      roads,
    ).size,
  ).toBe(0);
  const [a, b] = roads;
  expect(throughNodes(graph, [a!, { ...b!, roadHalfWidthM: b!.roadHalfWidthM + 0.2 }]).size).toBe(
    0,
  );
  expect(throughNodes(graph, [a!, { ...b!, dirX: 1, dirZ: 0 }]).size).toBe(0);
  expect(throughNodes(graph, [a!, b!, { ...b!, index: -1 }]).size).toBe(0);
});

it('keeps every deck triangle upright after packing the diagonal junctions to GPU precision', () => {
  const geo = roadGeometry(graph, true),
    p = geo.getAttribute('position');
  const index = geo.getIndex()!;
  let smallest = Infinity;
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i),
      b = index.getX(i + 1),
      c = index.getX(i + 2);
    const area =
      (p.getZ(b) - p.getZ(a)) * (p.getX(c) - p.getX(a)) -
      (p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a));
    smallest = Math.min(smallest, area);
  }
  expect(smallest).toBeGreaterThan(0);
  geo.dispose();
});

it('lays two pairs of grooved rails per block within the original grip pads', () => {
  const g = railGeometry(rails);
  const p = g.getAttribute('position');
  const beds = layout.surfacePads.filter((p) => p.surface === 'trolley_rail');
  expect(rails.length).toBe(10);
  expect(rails.length).toBe(beds.length);
  for (const e of rails) {
    const r = tracks(e);
    expect(r).toHaveLength(4);
    for (const k of [0, 2]) expect(r[k + 1]!.face - r[k]!.face).toBeCloseTo(gauge, 7);
    const b = beds.find((p) => p.id === 'pad_' + e.id)!;
    expect(b.halfWidthX).toBe(e.roadHalfWidthM);
    expect(b.halfLengthZ * 2).toBeCloseTo(e.lengthM + 2 * e.setbackM, 9);
    expect(b.centerX).toBe(e.startX);
  }
  for (let i = 0; i < p.count; i++) {
    if (
      !beds.some(
        (b) =>
          Math.abs(p.getX(i) - b.centerX) <= b.halfWidthX + 0.0001 &&
          Math.abs(p.getZ(i) - b.centerZ) <= b.halfLengthZ + 0.0001,
      )
    )
      throw Error('steel off pad at ' + i);
  }
  g.dispose();
});

it('cuts through a solid stop bar as well as oblique road paint, clearing all four running faces', () => {
  const e = rails[0]!;
  for (const yaw of [0, 0.31]) {
    const stripe: Placement = {
      center: [e.startX, 0.02, e.startZ + 3],
      size: [9, 1, 0.32],
      yaw,
      color: 0xffffff,
    };
    const g = paintGeometry([stripe], rails);
    const p = g.getAttribute('position'),
      idx = g.getIndex()!;
    expect(idx.count).toBe(30);
    for (let i = 0; i < idx.count; i += 3) {
      const xs = [0, 1, 2].map((k) => p.getX(idx.getX(i + k)));
      for (const { cut } of tracks(e))
        expect(
          Math.max(...xs) <= cut.startX - cut.roadHalfWidthM + 0.0001 ||
            Math.min(...xs) >= cut.startX + cut.roadHalfWidthM - 0.0001,
        ).toBe(true);
    }
    g.dispose();
  }
});

it('keeps the full set of stops and crossings on skew approaches clear of the neighbouring leg', () => {
  const mark = layout.street!.borders.paint;
  const stops = mark.filter((p) => p.color === 0xe4e6db);
  const bars = mark.filter((p) => p.color === 0xd7d7cb);
  const straight = throughNodes(graph, edges);
  let stopCount = 0,
    groups = 0;
  for (const e of edges) {
    if (e.district === 'highway' || e.lengthM < 21) continue;
    for (const start of [true, false]) {
      const n = graph.nodes[start ? e.fromNodeIndex : e.toNodeIndex]!;
      if (straight.has(n.index)) continue;
      const towards = start ? 1 : -1;
      const onLeg = (p: Placement, along: number) => {
        if (p.yaw !== e.yawRad) return false;
        const x = p.center[0] - n.x,
          z = p.center[2] - n.z;
        return (
          Math.abs(towards * (x * e.dirX + z * e.dirZ) - e.setbackM - along) < 0.0001 &&
          Math.abs(x * e.rightX + z * e.rightZ) <= e.roadHalfWidthM
        );
      };
      const zebra = bars.filter((p) => onLeg(p, -1.155));
      expect(zebra.length, e.id).toBeGreaterThan(1);
      groups++;
      if (start && e.oneWay) continue;
      const stop = stops.filter((p) => onLeg(p, 0.84));
      expect(stop.length, e.id).toBe(1);
      stopCount++;
    }
  }
  expect(stopCount).toBe(stops.length);
  expect(stopCount).toBe(262);
  expect(groups).toBeGreaterThan(262);
});

it('places every pothole lip within a millimetre of the tyre query at the actual depth', () => {
  const holes = layout.potholes!;
  const g = holeGeometry(holes);
  const p = g.getAttribute('position'),
    dims = g.getAttribute('hole'),
    index = g.getIndex()!;
  expect(holes).toHaveLength(28);
  let maxError = 0;
  for (let i = 0; i < index.count; i += 3) {
    const c = index.getX(i),
      a = index.getX(i + 1),
      b = index.getX(i + 2);
    const h = holes.find((x) => x.x === p.getX(c) && x.z === p.getZ(c))!;
    const d = Math.hypot((p.getX(a) + p.getX(b)) * 0.5 - h.x, (p.getZ(a) + p.getZ(b)) * 0.5 - h.z);
    maxError = Math.max(maxError, Math.abs(d - h.radiusM), Math.abs(dims.getY(c) - h.depthM));
  }
  expect(index.count).toBe(28 * 96 * 3);
  expect(maxError).toBeLessThan(0.001);
  g.dispose();
});

it('follows the same stripe phase in both storage directions of a two-way boulevard', () => {
  const roads = edges.filter((e) => e.streetName === 'Broad St' && !e.oneWay && e.laneCount === 2);
  expect(roads.length).toBeGreaterThan(5);
  const reversed = roads.map((e) => graph.edges[e.oppositeEdgeIndex]!);
  const through = throughNodes(graph, edges);
  function outline(links: typeof roads) {
    return lanePaint(links, through)
      .map((m) =>
        [m.x, m.z, m.halfWidthX, m.halfLengthZ, m.colorHex]
          .map((v) => Math.round(v * 1000))
          .join('/'),
      )
      .sort();
  }
  expect(outline(roads)).toEqual(outline(reversed));
  const line = lanePaint(roads, through);
  const dashes = line.filter((m) => m.colorHex === 0xe2e8f0 && m.halfLengthZ > 1.5499);
  expect(dashes.length).toBeGreaterThan(50);
  for (const m of dashes) {
    expect(Math.abs(m.x)).toBeCloseTo(4.2, 6);
    expect(m.z / 12).toBeCloseTo(Math.round(m.z / 12), 6);
  }
});
