import * as THREE from 'three';
import { MeshBasicNodeMaterial, type WebGPURenderer } from 'three/webgpu';
import { vec3 } from 'three/tsl';
import { pavementBoundary, stationTable } from '../../src/renderer/circuit-projection';
import { TrackPosition, type Track } from '../../src/shared/circuit/track';
import { edge, rise } from '../../src/shared/circuit/ribbon';
import type { Vec3, SurfaceTag } from '../../src/shared/types';

// Render the exact TSL inputs as one floating point texel per sample. The
// fourth channel is reserved for alpha. Keep this out of the game scene.
export class SurfaceStudy {
  samples: {
    face: number;
    position: Vec3;
    boundary: number;
    kerb: boolean;
    concrete: boolean;
    tag: SurfaceTag | undefined;
  }[] = [];
  previous = 0;
  private readonly loc: TrackPosition;
  constructor(readonly track: Track) {
    this.loc = new TrackPosition(track, 0);
  }
  point(face: number, position: Vec3, tag?: SurfaceTag) {
    const q = this.loc.update(position, face);
    const p = this.track.points[q.index]!;
    const boundary = Math.abs(q.lateral) - q.width;
    this.samples.push({ face, position, boundary, kerb: p.kerb, concrete: p.concrete, tag });
  }
  survey() {
    const { points } = this.track;
    for (const [i, a] of points.entries()) {
      const b = points[(i + 1) % points.length]!;
      for (const band of a.kerb ? [-3, -1, 1, 3] : [-1, 1]) {
        const u = edge(a, band),
          v = edge(b, band);
        for (const t of [0.02, 0.1, 0.25, 0.5, 0.75, 0.9, 0.98]) {
          this.point(i, {
            x: (a.x + u * a.rx) * (1 - t) + (b.x + v * b.rx) * t,
            y: (a.y + rise(a, band)) * (1 - t) + (b.y + rise(b, band)) * t,
            z: (a.z + u * a.rz) * (1 - t) + (b.z + v * b.rz) * t,
          });
          const offset = Math.abs(band) === 3 ? 0.85 : 0;
          this.previous = Math.max(this.previous, Math.abs(this.samples.at(-1)!.boundary - offset));
        }
      }
    }
  }

  async compare(renderer: WebGPURenderer) {
    const width = 512,
      height = Math.ceil(this.samples.length / width);
    const geo = new THREE.BufferGeometry();
    const coords = new Float32Array(this.samples.length * 12);
    const station = new Float32Array(this.samples.length * 16);
    const indices = new Uint32Array(this.samples.length * 6);
    for (const [i, { face, position: p }] of this.samples.entries()) {
      const x = i % width,
        y = Math.floor(i / width),
        a = this.track.points[face]!,
        k = i * 4;
      coords.set([x, y, 0, x + 1, y, 0, x + 1, y + 1, 0, x, y + 1, 0], k * 3);
      indices.set([k, k + 1, k + 2, k, k + 2, k + 3], i * 6);
      for (let v = 0; v < 4; v++) station.set([p.x - a.x, p.y - a.y, p.z - a.z, face], (k + v) * 4);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(coords, 3));
    geo.setAttribute('station', new THREE.BufferAttribute(station, 4));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
    const table = stationTable(this.track);
    const m = new MeshBasicNodeMaterial();
    const { beyond, kerb, concrete } = pavementBoundary(table);
    m.colorNode = vec3(beyond.add(20), kerb, concrete);
    const target = new THREE.RenderTarget(width, height, {
      type: THREE.FloatType,
      depthBuffer: false,
    });
    try {
      const scene = new THREE.Scene();
      scene.add(new THREE.Mesh(geo, m));
      const camera = new THREE.OrthographicCamera(0, width, height, 0, 0.1, 10);
      camera.position.z = 1;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      const bytes = await renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height);
      const values = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
      const flip = !!(renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend;
      let max = 0,
        wrong = 0,
        first = null;
      for (const [i, s] of this.samples.entries()) {
        const k = 4 * (flip ? (height - 1 - Math.floor(i / width)) * width + (i % width) : i);
        const delta = Math.abs(values[k]! - 20 - s.boundary);
        max = Math.max(max, delta);
        const edge = values[k]! - 20;
        const tag =
          edge <= 0
            ? values[k + 2]! > 0.5
              ? 'concrete'
              : 'asphalt'
            : edge <= 0.85 && values[k + 1]! > 0.5
              ? 'kerb'
              : 'grass';
        if (
          (s.tag !== undefined && s.tag !== tag) ||
          delta > 0.002 ||
          values[k + 1]! > 0.5 !== s.kerb ||
          values[k + 2]! > 0.5 !== s.concrete
        ) {
          wrong++;
          first ??= { i, s, got: Array.from(values.slice(k, k + 3)) };
        }
      }
      return { samples: this.samples.length, before: this.previous, max, wrong, first };
    } finally {
      renderer.setRenderTarget(null);
      target.dispose();
      geo.dispose();
      m.dispose();
      table.dispose();
    }
  }
}
