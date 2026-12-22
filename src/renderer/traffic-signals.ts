import * as THREE from 'three';
import { evaluateSignalAspect, type RoadEdge, type RoadGraph } from '../shared/road-graph';
import type { PoleSnapshot } from '../shared/types';
import { fixture, signalMasts } from '../shared/street-layout';
import { fallenPole, bendPole, FALL_SEC } from './fallen-pole';
import { streetRanges, StreetRange } from './street-range';
import { StreetNames } from './street-names';
import { MeshBatch } from './mesh-batch';

// A staggered emitter array, sealed rim and top reflection share one
// small linear texture. Mips merge the emitters into a solid light at
// normal approach distances. Aspect colour stays on the instance.
function signalLens() {
  const size = 128;
  const pixels = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) {
    const y = (2 * (j + 0.5)) / size - 1;
    const row = Math.round(y * 8.66);
    for (let i = 0; i < size; i++) {
      const x = (2 * (i + 0.5)) / size - 1;
      const u = x * 7.5 - 0.5 * (row & 1);
      const r = Math.hypot(x, y);
      const d = Math.hypot(u - Math.round(u), y * 8.66 - row);
      const core = 1 - THREE.MathUtils.smoothstep(d, 0.194, 0.51);
      const lens = 1 - THREE.MathUtils.smoothstep(r, 0.827, 1.002);
      const shine = Math.exp(-108 * (r - 0.752) ** 2) * Math.max(y, 0);
      // The unused corners of the square still feed the final mips.
      // Extend the emitter field past the gasket to preserve its energy.
      const light = (0.409 + core * 0.661) * (r > 1.015 ? 1 : 0.486 + 0.514 * lens);
      const k = (j * size + i) * 4;
      for (let c = 0; c < 3; c++)
        pixels[k + c] = Math.min(255, Math.round(255 * (light + shine * (0.257 + 0.08 * c))));
      pixels[k + 3] = 255;
    }
  }
  const map = new THREE.DataTexture(pixels, size, size);
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipMapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

export function signalHousing() {
  const body = new MeshBatch();
  const metal = 0x314052;
  body.box(metal, [fixture.signalShaft, 6.65, fixture.signalShaft], [0, 3.325, 0]);
  body.box(
    metal,
    [fixture.signalWidth, fixture.signalHeight, fixture.signalWidth],
    [0, fixture.signalHeight / 2, 0],
  );
  body.box(
    0x867a67,
    [fixture.signalWidth + 0.001, 0.053, fixture.signalWidth + 0.001],
    [0, fixture.signalHeight - 0.084, 0],
  );
  body.box(metal, [4.55, 0.137, 0.134], [-2.08, 6.35, 0]);
  body.box(0xe2a741, [0.703, 1.75, 0.328], [-4.05, 5.463, 0], 0.042);
  body.box(0x303745, [0.614, 1.655, 0.34], [-4.05, 5.463, 0.012], 0.026);
  for (const s of [-1, 1]) {
    body.box(0x171e27, [0.612, 0.018, 0.024], [-4.05, 5.463 + s * 0.263, 0.186]);
    body.box(0x887246, [0.048, 1.48, 0.036], [-4.05 + s * 0.258, 5.463, -0.17]);
  }
  body.box(0x27665c, [3.16, 0.678, 0.118], [-1.87, 5.821, 0.005]);
  // Folded metal backing and clamps on the reverse side.
  body.box(0x576369, [3.16, 0.677, 0.042], [-1.87, 5.821, -0.063]);
  for (const x of [-3.05, -0.66]) body.box(0x24303b, [0.072, 0.945, 0.094], [x, 5.912, -0.116]);
  body.add(
    new THREE.BoxGeometry(1.99, 0.092, 0.103).rotateZ(-0.388).translate(-0.927, 5.972, -0.162),
    metal,
  );
  body.box(0xdedccb, [3.12, 0.034, 0.126], [-1.87, 5.515, 0.005]);
  for (let i = -1; i <= 1; i++) {
    const y = 5.463 + i * 0.525;
    body.box(0x895d22, [0.501, 0.364, 0.037], [-4.05, y, -0.172]);
    // A pressed bezel around the inactive glass. Keep the front lip
    // behind the illuminated face even on a steep approach.
    body.add(
      new THREE.CylinderGeometry(0.225, 0.247, 0.049, 20, 1, true)
        .rotateX(Math.PI / 2)
        .translate(-4.05, y, 0.206),
      0x687183,
    );
    body.add(new THREE.RingGeometry(0.201, 0.225, 20).translate(-4.05, y, 0.231), 0x9ca2a7);
    body.add(
      new THREE.CylinderGeometry(0.202, 0.202, 0.056, 20)
        .rotateX(Math.PI / 2)
        .translate(-4.05, y, 0.205),
      0x182639,
    );
    body.add(
      new THREE.RingGeometry(0.161, 0.174, 20, 1, 0.56, 1.9).translate(-4.05, y, 0.234),
      0x566377,
    );
    for (const s of [-1, 1]) {
      body.box(0xcabc94, [0.037, 0.109, 0.057], [-4.05 + s * 0.295, y, 0.171]);
    }
  }
  return body.build();
}

type Signal = { id: string; edge: RoadEdge; transform: THREE.Matrix4 };
export class TrafficSignals {
  private readonly names?: StreetNames;
  private readonly poles;
  private readonly lights;
  private readonly signals: Signal[] = [];
  private lastUpdate = -1;
  private revision = -1;
  private falling = false;
  private readonly circle = new THREE.Matrix4();
  private readonly red = new THREE.Color(0xff4339);
  private readonly amber = new THREE.Color(0xffce22);
  private readonly green = new THREE.Color(0x3ffab2);

  constructor(
    private readonly graph: RoadGraph,
    group: THREE.Group,
    showNames = false,
    masts = signalMasts(graph),
    range = new StreetRange(false),
  ) {
    for (const mast of masts) {
      const edge = graph.edges[mast.edgeIndex]!;
      const transform = new THREE.Matrix4()
        .makeRotationY(mast.yawRad)
        .setPosition(mast.centerX, 0, mast.centerZ);
      this.signals.push({ id: mast.id, edge, transform });
    }
    if (showNames && this.signals.length)
      this.names = new StreetNames(graph, this.signals, group, range);
    const count = Math.max(1, this.signals.length);
    this.poles = new THREE.InstancedMesh(
      signalHousing(),
      range.surface(streetRanges.signal, { vertexColors: true }),
      count,
    );
    this.lights = new THREE.InstancedMesh(
      new THREE.CircleGeometry(0.196, 36),
      range.light(streetRanges.signal, {
        color: new THREE.Color(1.47, 1.47, 1.47),
        map: signalLens(),
        toneMapped: false,
      }),
      count,
    );
    this.lights.setColorAt(0, this.red);
    this.poles.castShadow = this.poles.receiveShadow = true;
    this.poles.frustumCulled = this.lights.frustumCulled = false;
    this.poles.count = this.lights.count = 0;
    group.add(this.poles, this.lights);
  }

  update(x: number, z: number, time: number, poles?: PoleSnapshot) {
    const revision = poles?.revision ?? 0;
    if (!this.falling && this.revision === revision && Math.abs(time - this.lastUpdate) < 0.125)
      return;
    this.revision = revision;
    this.falling = false;
    this.poles.count = 0;
    this.lastUpdate = time;
    let visible = 0;
    for (let i = 0; i < this.signals.length; i++) {
      const { id, edge, transform } = this.signals[i]!;
      // The render pivot is beside the lane, offset from its graph node.
      // Reserve the sweep of the mast and motion until the next update.
      const dx = transform.elements[12] - x,
        dz = transform.elements[14] - z;
      const radius = streetRanges.signal.end + 24;
      if (dx * dx + dz * dz > radius * radius) continue;
      const broken = fallenPole(poles, id);
      this.poles.setMatrixAt(
        this.poles.count++,
        broken ? bendPole(transform, broken, time, true) : transform,
      );
      if (broken) {
        if (time - broken.at < FALL_SEC) this.falling = true;
        continue;
      }
      const aspect = evaluateSignalAspect(this.graph.nodes[edge.toNodeIndex]!, edge, time);
      const slot = aspect === 'red' ? 1 : aspect === 'yellow' ? 0 : -1;
      this.circle.makeTranslation(-4.05, 5.463 + slot * 0.525, 0.258).premultiply(transform);
      this.lights.setMatrixAt(visible, this.circle);
      this.lights.setColorAt(visible, slot === 1 ? this.red : slot === 0 ? this.amber : this.green);
      this.names?.show(i, visible);
      visible++;
    }
    this.names?.draw(visible);
    this.lights.count = visible;
    this.poles.instanceMatrix.needsUpdate = this.lights.instanceMatrix.needsUpdate = true;
    if (this.lights.instanceColor) this.lights.instanceColor.needsUpdate = true;
  }

  dispose() {
    this.names?.dispose();
    this.lights.material.map?.dispose();
    for (const obj of [this.poles, this.lights]) {
      obj.geometry.dispose();
      obj.material.dispose();
      obj.dispose();
    }
  }
}
