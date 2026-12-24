import { guideProfile } from '../src/data/guide-profile';
import { VEHICLE_PRESETS } from '../src/shared/presets';
import { STOCK_ASSISTS } from '../src/shared/driver-settings';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { PHILLY_GRAPH as graph, PHILLY_WORLD_LAYOUT as layout } from '../src/data/philly-city';
import { forecourtField } from '../src/renderer/plaza';
import { TrafficSignals } from '../src/renderer/traffic-signals';
import { GuideMarks } from '../src/renderer/circuit-guide';
import { CornerGuide } from '../src/shared/circuit/guide';
import { parseTrack, TrackPosition } from '../src/shared/circuit/track';
import { streets } from '../src/shared/street-border';
import { lanePaint, throughNodes } from '../src/shared/street-paint';

it('retains the unpainted gap between wider expressway stripes and ordinary double lines', () => {
  const roads = streets(graph);
  const through = throughNodes(graph, roads);
  for (const highway of [true, false]) {
    const edges = roads.filter((e) => !e.oneWay && (e.district === 'highway') === highway);
    expect(edges.length).toBeGreaterThan(0);
    for (const e of edges) {
      const pair = lanePaint([e], through).filter((p) => p.colorHex === 0xffcf36);
      expect(pair.length).toBe(2);
      const offsets = pair.map((m) => {
        expect(m.halfWidthX * 2).toBeCloseTo(highway ? 0.18 : 0.14);
        return (m.x - e.startX) * e.rightX + (m.z - e.startZ) * e.rightZ;
      });
      expect(offsets[1]! - offsets[0]! - pair[0]!.halfWidthX * 2).toBeCloseTo(0.096, 6);
    }
  }
});

it('follows the rotated facade and the curb in world metres and leaves the open court neutral', () => {
  const field = forecourtField({
    ...layout,
    halfExtentM: 512,
    street: { ...layout.street!, trees: [] },
    landmarks: [],
    buildings: [
      {
        ...layout.buildings![0]!,
        centerX: 0.5,
        centerZ: 0.5,
        halfWidthX: 10,
        halfLengthZ: 24,
        yawRad: Math.PI / 2,
        colorHex: 0xa44221,
      },
    ],
    curbs: [
      {
        ...layout.curbs[0]!,
        centerX: 0.5,
        centerZ: 44.5,
        halfWidthX: 0.17,
        halfLengthZ: 20,
        yawRad: Math.PI / 2,
      },
    ],
  });
  const at = (x: number, z: number) =>
    Array.from(field.slice(((z + 512) * 1024 + x + 512) * 4, ((z + 512) * 1024 + x + 512) * 4 + 4));
  expect(at(27, 0)).toEqual(at(0, 13));
  expect(at(27, 0)[0]).toBeLessThan(at(35, 0)[0]!);
  expect(at(27, 0)[2]).toBeLessThan(50);
  expect((at(35, 0)[1]! * 24) / 255).toBeCloseTo(11, 1);
  expect(at(12, 44)[3]).toBe(0);
  expect((at(12, 50)[3]! * 12) / 255).toBeCloseTo(5.83, 1);
  expect(at(65, 25)).toEqual([255, 255, 255, 255]);
});

it('contains the old signal silhouette and retains a bright distant mip for each aspect', () => {
  const signals = new TrafficSignals(graph, new THREE.Group(), false);
  try {
    const light = signals['lights'];
    const { radius, segments } = light.geometry.parameters;
    expect(radius * Math.cos(Math.PI / segments)).toBeGreaterThan(0.193);
    const m = light.material,
      map = m.map as THREE.DataTexture;
    expect(map.generateMipmaps).toBe(true);
    const { width, height, data } = map.image;
    if (!data) throw Error('Uninitialized signal lens');
    for (const [channel, gain] of m.color.toArray().entries()) {
      let total = 0;
      for (let i = channel; i < width * height * 4; i += 4) total += data[i]!;
      expect((gain * total) / (width * height * 255)).toBeGreaterThan(0.88);
    }
  } finally {
    signals.dispose();
  }
});

it('keeps the centre of each guide at its banked station across the timing line', () => {
  const track = parseTrack(JSON.parse(readFileSync('public/circuits/south.json', 'utf8')), 'south');
  const loc = new TrackPosition(track, track.points.length - 4);
  const marks = new GuideMarks(new THREE.Scene());
  const coach = new CornerGuide(
    track,
    true,
    guideProfile(VEHICLE_PRESETS.ff_compact, 'Sport', STOCK_ASSISTS),
    'sport',
  );
  try {
    const mesh = marks['mesh'];
    const geometry = mesh.geometry;
    const pos = geometry.getAttribute('position');
    const rgb = geometry.getAttribute('color');
    const src = geometry.getIndex()!;
    expect(pos.count).toBe(18 * 30);
    expect(src.count).toBe(18 * 84);
    const tint = (j: number) => new THREE.Vector3().fromBufferAttribute(rgb, src.getX(j));
    const brightness = new THREE.Vector3(0.2126, 0.7152, 0.0722);
    for (const index of [track.points.length - 4, 0, 1, 13]) {
      loc.index = index;
      loc.s = track.points[index]!.s;
      marks.update(coach, loc, 26);
      expect(mesh.visible).toBe(true);
      // Only inspect the populated buffers. The uninitialised colours of
      // every vertex are identical, even if a triangle crosses the rim.
      for (let i = 0; i < src.count; i += 3) {
        expect(tint(i).equals(tint(i + 1)) && tint(i).equals(tint(i + 2))).toBe(true);
      }
      for (let i = 0; i < 18; i++) {
        const j = (index - (index % 2) + 4 + 2 * i) % track.points.length;
        const p = track.points[j]!;
        const k = 30 * i;
        expect(pos.getX(k + 1)).toBeCloseTo(p.x + p.rz * 0.02, 3);
        expect(pos.getZ(k + 1)).toBeCloseTo(p.z - p.rx * 0.02, 3);
        for (let v = 0; v < 6; v++) {
          const get = (t: number) => new THREE.Vector3().fromBufferAttribute(pos, k + v + 6 * t);
          const face = get(0),
            rim = get(2),
            edge = get(4);
          expect(face.distanceTo(get(1))).toBe(0);
          expect(rim.distanceTo(get(3))).toBe(0);
          expect(rim.distanceTo(edge)).toBeGreaterThan(0.01);
          const center = new THREE.Vector3().fromBufferAttribute(rgb, k + v);
          const inside = new THREE.Vector3().fromBufferAttribute(rgb, k + v + 6);
          const outside = new THREE.Vector3().fromBufferAttribute(rgb, k + v + 18);
          expect(inside.dot(brightness)).toBeGreaterThan(center.dot(brightness));
          expect(center.dot(brightness)).toBeGreaterThan(outside.dot(brightness));
          expect(inside.distanceTo(outside)).toBeGreaterThan(0.2);
          expect(
            Math.abs(face.distanceTo(rim) + rim.distanceTo(edge) - face.distanceTo(edge)),
          ).toBeLessThan(0.001);
        }
      }
    }
    coach.enabled = false;
    marks.update(coach, loc, 26);
    expect(mesh.visible).toBe(false);
  } finally {
    marks.dispose();
  }
});
