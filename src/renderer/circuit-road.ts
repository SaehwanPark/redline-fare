import * as THREE from 'three';
import { circuitTiles, edge } from '../shared/circuit/ribbon';
import type { Track } from '../shared/circuit/track';
import { rubberLine } from './circuit-rubber';
import { roadPlanes } from './circuit-planes';
import { trackFinish } from './circuit-asphalt';
import { drawSimpleGrid, simpleGridUV } from './circuit-grid';
import { layGrass } from './track-grass';
import { barriers } from './circuit-barrier';
import type { CircuitBatches } from './circuit-batches';
import type { Disposable } from './mesh-batch';

// Last-resort WebGLRenderer without nodes. Both normal Chrome backends
// use the same per-fragment projection and PBR material in trackFinish.
function simpleFinish(track: Track, resources: Disposable[]) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 2048;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#656463';
  g.fillRect(0, 0, 256, 8);
  g.fillStyle = '#b0a795';
  g.fillRect(256, 0, 128, 8);
  for (const x of [3, 248, 258, 380]) {
    g.fillStyle = '#efeee4';
    g.fillRect(x, 0, x > 256 ? 2 : 5, 8);
  }
  for (const [x, colour] of [
    [384, '#637838'],
    [432, '#ce3333'],
    [472, '#e6e1d8'],
  ] as const) {
    g.fillStyle = colour;
    g.fillRect(x, 0, 48, 8);
  }
  drawSimpleGrid(g, track);
  const map = new THREE.CanvasTexture(canvas);
  resources.push(map);
  return new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide });
}

export function roadGeometry(track: Track, tiles: ReturnType<typeof circuitTiles>, nodes: boolean) {
  const xyz: number[] = [],
    uv: number[] = [],
    wear: number[] = [],
    station: number[] = [],
    indices: number[] = [];
  const line = rubberLine(track);
  for (const { floor } of tiles) {
    for (const [k, i] of floor.segments.entries()) {
      const a = track.points[i]!,
        next = (i + 1) % track.points.length;
      const b = track.points[next]!;
      const base = xyz.length / 3;
      for (let band = -4; band <= 4; band++) {
        for (const p of [a, b]) {
          const t = (k * 18 + (band + 4) * 2 + (p === a ? 0 : 1)) * 3;
          const x = floor.xyz[t]!,
            y = floor.xyz[t + 1]!,
            z = floor.xyz[t + 2]!;
          xyz.push(x, y, z);
          if (nodes) {
            station.push(x - a.x, y - a.y, z - a.z, i);
            const trace = line[p === a ? i : next]!;
            const rail = Math.abs(band) === 4;
            const shade =
              0.92 + 0.12 * Math.cos(p.x * 0.18 + p.z * 0.21) + 0.081 * Math.sin(p.s * 0.42);
            // Keep the seam duplicated for both the UV and the grid index.
            const upstream = track.points.length - i - (p === a ? 0 : 1);
            wear.push(
              trace.lateral,
              trace.work,
              (rail ? 0.45 : 1) * shade,
              trace.half,
              trace.scatter,
              trace.braking,
              upstream,
              p.runoff,
            );
            uv.push(edge(p, band), p === a ? a.s : track.closed ? b.s || track.length : b.s);
          } else {
            // UV seams for the non-node atlas must not interpolate across
            // neighbouring materials. Expand only this legacy path.
            if (band === 4 || p === b) continue;
            const road = band === -1 || band === 0;
            if (road && simpleGridUV(track, i, band, uv)) continue;
            const stripe = a.kerb && band !== -4 && band !== 3;
            const x = road
              ? a.concrete
                ? 320 + band * 63
                : 128 + band * 127
              : stripe
                ? i % 2
                  ? 450
                  : 490
                : 405;
            const y = road ? x + (a.concrete ? 63 : 127) : x;
            for (const u of [x, y, y, x, y, x]) uv.push(u / 512, 1 - 4 / 2048);
          }
        }
      }
      for (let j = 0; j < 8; j++) {
        const u = base + 2 * j;
        indices.push(u, u + 2, u + 3, u, u + 3, u + 1);
      }
    }
  }
  let geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  if (nodes) {
    geo.setAttribute('station', new THREE.Float32BufferAttribute(station, 4));
    const measured = new THREE.InterleavedBuffer(new Float32Array(wear), 8);
    geo.setAttribute('wear', new THREE.InterleavedBufferAttribute(measured, 4, 0));
    geo.setAttribute('passes', new THREE.InterleavedBufferAttribute(measured, 4, 4));
  }
  geo.setIndex(indices);
  geo.computeVertexNormals();
  if (!nodes) {
    const expanded = geo.toNonIndexed();
    geo.dispose();
    geo = expanded;
  }
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return geo;
}

export function buildCircuitRoad(
  track: Track,
  scene: THREE.Scene,
  dispose: Disposable[],
  batches: CircuitBatches,
  nodes: boolean,
  corner: 0 | 2,
) {
  const tiles = circuitTiles(track);
  const geo = roadGeometry(track, tiles, nodes);
  const partition = nodes ? roadPlanes(geo, corner) : geo.index;
  const finish = nodes ? trackFinish(track, dispose) : undefined;
  const mat = finish?.mat ?? simpleFinish(track, dispose);
  batches.surfaces.surface(scene, geo, mat, dispose, partition);
  dispose.push(geo, mat);
  if (nodes && track.id !== 'lab') layGrass(track, tiles, scene, batches.grass, dispose);
  barriers(
    track,
    tiles.map((t) => t.wall),
    scene,
    dispose,
    batches,
  );
  return finish?.rear;
}
