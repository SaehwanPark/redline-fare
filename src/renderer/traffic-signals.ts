import * as THREE from 'three';
import { evaluateSignalAspect, type RoadEdge, type RoadGraph } from '../shared/road-graph';
import type { PoleSnapshot } from '../shared/types';
import { fixture, signalMasts } from '../shared/street-layout';
import { fallenPole, bendPole, FALL_SEC } from './fallen-pole';
import { StreetNames } from './street-names';
import { MeshBatch } from './mesh-batch';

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
  body.box(0xe2a741, [0.703, 1.75, 0.328], [-4.05, 5.463, 0]);
  body.box(0x191d27, [0.614, 1.655, 0.34], [-4.05, 5.463, 0.012]);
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
    body.box(0x895d22, [0.501, 0.364, 0.037], [-4.05, 5.463 + i * 0.525, -0.172]);
    body.add(
      new THREE.CylinderGeometry(0.227, 0.227, 0.109, 10)
        .rotateX(Math.PI / 2)
        .translate(-4.05, 5.463 + i * 0.525, 0.198),
      0x060c15,
    );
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
  ) {
    for (const mast of masts) {
      const edge = graph.edges[mast.edgeIndex]!;
      const transform = new THREE.Matrix4()
        .makeRotationY(mast.yawRad)
        .setPosition(mast.centerX, 0, mast.centerZ);
      this.signals.push({ id: mast.id, edge, transform });
    }
    if (showNames && this.signals.length) this.names = new StreetNames(graph, this.signals, group);
    const count = Math.max(1, this.signals.length);
    this.poles = new THREE.InstancedMesh(
      signalHousing(),
      new THREE.MeshStandardMaterial({ vertexColors: true }),
      count,
    );
    this.lights = new THREE.InstancedMesh(
      new THREE.CircleGeometry(0.193, 12),
      new THREE.MeshBasicMaterial({ toneMapped: false }),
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
      const dx = edge.endX - x,
        dz = edge.endZ - z;
      if (dx * dx + dz * dz > 315 * 315) continue;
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
    for (const obj of [this.poles, this.lights]) {
      obj.geometry.dispose();
      obj.material.dispose();
      obj.dispose();
    }
  }
}
