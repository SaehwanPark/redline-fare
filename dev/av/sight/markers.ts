import * as T from 'three';
import type { RendererController } from '../../../src/renderer';
import { boardPositions } from '../../../src/renderer/circuit-boards';
import { offset } from '../../../src/renderer/circuit-location';
import { edge } from '../../../src/shared/circuit/ribbon';
import { evaluateSignalAspect } from '../../../src/shared/road-graph';
import { PHILLY_GRAPH as graph, PHILLY_WORLD_LAYOUT as city } from '../../../src/data/philly-city';
import type { Track } from '../../../src/shared/circuit/track';
import type { Scene } from './route';

const material = (color: number) =>
  new T.MeshBasicMaterial({
    color,
    toneMapped: false,
    fog: false,
    side: T.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
export function markers(kind: Scene, r: RendererController, track?: Track) {
  const group = new T.Group();
  group.visible = false;
  r['built'].scene.add(group);
  const ink = material(0xff00ff),
    second = material(0x00ff00);
  const target = new T.Vector3();
  let refresh: (s: number) => void = () => {};
  if (kind === 'city') {
    const mast = city.street!.signals.find((s) => s.edgeIndex === 421)!;
    const e = graph.edges[mast.edgeIndex]!;
    const strip = city.street!.borders.paint.find(
      (s) =>
        Math.abs(s.center[2] - e.endZ - 0.84) < 0.015 &&
        s.center[0] > 0 &&
        s.center[0] < 8 &&
        s.color === 0xe4e6db,
    )!;
    const line = new T.Mesh(
      new T.PlaneGeometry(strip.size[0], strip.size[2]).rotateX(-Math.PI / 2),
      second,
    );
    line.position.set(strip.center[0], 0.004, strip.center[2]);
    group.add(line);
    const lens = new T.Mesh(new T.CircleGeometry(0.196, 36), ink);
    refresh = (seconds) => {
      const state = evaluateSignalAspect(graph.nodes[e.toNodeIndex]!, e, seconds);
      lens.position.set(
        mast.centerX - 4.05,
        5.463 + (state === 'red' ? 1 : state === 'green' ? -1 : 0) * 0.525,
        mast.centerZ + 0.262,
      );
      target.copy(lens.position);
    };
    group.add(lens);
  } else if (kind === 'night') {
    // Use the opponent's real lamp triangles, including both banks.
    const body = r['rivals'][0]!['shell'];
    const src = body.geometry;
    const clone = src.clone();
    const stops = src.getAttribute('stopLight');
    const indices = src.index;
    const use: number[] = [];
    for (let k = 0; k < (indices?.count ?? stops.count); k++) {
      const i = indices?.getX(k) ?? k;
      if (stops.getX(i) > 0) use.push(i);
    }
    if (!use.length || use.length % 3) throw Error('Brake lens geometry');
    clone.setIndex(use);
    const lamps = new T.Mesh(clone, ink);
    group.add(lamps);
    refresh = () => {
      body.updateWorldMatrix(true, false);
      body.matrixWorld.decompose(lamps.position, lamps.quaternion, lamps.scale);
      target.copy(lamps.position);
    };
  } else {
    const points: number[] = [];
    if (kind === 'gp') {
      const { p, side, h } = boardPositions(track!).brakes[1]!;
      const center = edge(p, side * 4) + side * 1.14;
      for (const v of [0, 1.03])
        for (const u of [-1, 1]) points.push(...offset(p, center + u, h + v, -0.006));
      target.fromArray(offset(p, center, h + 0.515));
    } else {
      const p = track!.points[2699]!;
      for (const v of [-1.5, 1.5])
        for (const u of [-1.5, 1.5]) points.push(...offset(p, u, 0.035, v));
      target.fromArray(offset(p, 0, 0.035));
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(points, 3));
    geo.setIndex([0, 1, 2, 2, 1, 3]);
    group.add(new T.Mesh(geo, ink));
  }
  const off = material(0);
  const surfaces = group.children.map((o) => [o as T.Mesh, (o as T.Mesh).material] as const);
  const canvas = document.createElement('canvas');
  canvas.width = innerWidth;
  canvas.height = innerHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  let prev: ImageData;
  const source = r['renderer'];
  return {
    raw: () => canvas.toDataURL().split(',')[1]!,
    black: () => {
      ctx.putImageData(prev, 0, 0);
      return canvas.toDataURL().split(',')[1]!;
    },
    refresh,
    read(camera: T.PerspectiveCamera) {
      group.visible = true;
      for (const [o] of surfaces) o.material = off;
      source.render(r['built'].scene, camera);
      ctx.drawImage(source.domElement, 0, 0, innerWidth, innerHeight);
      prev = ctx.getImageData(0, 0, innerWidth, 787);
      const before = prev.data;
      for (const [o, color] of surfaces) o.material = color;
      source.render(r['built'].scene, camera);
      group.visible = false;
      ctx.drawImage(source.domElement, 0, 0, innerWidth, innerHeight);
      const { data } = ctx.getImageData(0, 0, innerWidth, 787);
      const point = target.clone().project(camera);
      const cx = ((1 + point.x) * innerWidth) / 2;
      let left = 0,
        right = 0,
        bar = 0,
        x0 = innerWidth,
        x1 = 0,
        y0 = innerHeight,
        y1 = 0;
      for (let k = 0; k < data.length; k += 4) {
        const a = data[k]! - before[k]!,
          b = data[k + 1]! - before[k + 1]!,
          c = data[k + 2]! - before[k + 2]!;
        if (kind === 'city' && b > 32 && b > Math.max(a, c)) bar++;
        if (a <= 32 || c <= 32 || b >= Math.min(a, c)) continue;
        const x = (k / 4) % innerWidth,
          y = Math.floor(k / 4 / innerWidth);
        if (x < cx) left++;
        else right++;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
      return { left, right, bar, x0, x1, y0, y1, cx, cy: ((1 - point.y) * 787) / 2 };
    },
    dispose() {
      group.removeFromParent();
      off.dispose();
      ink.dispose();
      second.dispose();
      group.traverse((o) => {
        if (o instanceof T.Mesh) o.geometry.dispose();
      });
    },
  };
}
