import * as THREE from 'three';
import { evaluateSignalAspect, type RoadEdge, type RoadGraph } from '../shared/road-graph';
import { StreetNames } from './street-names';
import { MeshBatch } from './mesh-batch';

function mast() {
  const body = new MeshBatch();
  const metal = 0x314052;
  body.box(metal, [0.184, 6.65, 0.184], [0, 3.325, 0]);
  body.box(metal, [0.347, 0.57, 0.347], [0, 0.285, 0]);
  body.box(metal, [4.55, 0.137, 0.134], [-2.08, 6.35, 0]);
  body.box(0xe2a741, [0.703, 1.75, 0.328], [-4.05, 5.463, 0]);
  body.box(0x191d27, [0.614, 1.655, 0.34], [-4.05, 5.463, 0.012]);
  body.box(0x27665c, [3.16, 0.678, 0.118], [-1.87, 5.821, 0.005]);
  body.box(0xdedccb, [3.12, 0.034, 0.126], [-1.87, 5.515, 0.005]);
  for (let i = -1; i <= 1; i++) {
    body.add(
      new THREE.CylinderGeometry(0.227, 0.227, 0.109, 10)
        .rotateX(Math.PI / 2)
        .translate(-4.05, 5.463 + i * 0.525, 0.198),
      0x060c15,
    );
  }
  return body.build();
}

type Signal = { edge: RoadEdge; transform: THREE.Matrix4 };
export class TrafficSignals {
  private readonly names?: StreetNames;
  private readonly poles;
  private readonly lights;
  private readonly signals: Signal[] = [];
  private lastUpdate = -1;
  private readonly circle = new THREE.Matrix4();
  private readonly red = new THREE.Color(0xff4339);
  private readonly amber = new THREE.Color(0xffce22);
  private readonly green = new THREE.Color(0x3ffab2);

  constructor(
    private readonly graph: RoadGraph,
    group: THREE.Group,
    showNames = false,
  ) {
    for (const node of graph.nodes) {
      if (!node.hasSignal) continue;
      for (const index of node.incomingEdgeIndices) {
        const edge = graph.edges[index]!;
        const offset = edge.roadHalfWidthM + 1.2;
        const transform = new THREE.Matrix4()
          .makeRotationY(edge.yawRad)
          .setPosition(edge.endX + edge.rightX * offset, 0, edge.endZ + edge.rightZ * offset);
        this.signals.push({ edge, transform });
      }
    }
    if (showNames && this.signals.length) this.names = new StreetNames(graph, this.signals, group);
    const count = Math.max(1, this.signals.length);
    this.poles = new THREE.InstancedMesh(
      mast(),
      new THREE.MeshStandardMaterial({ vertexColors: true }),
      count,
    );
    this.lights = new THREE.InstancedMesh(
      new THREE.CircleGeometry(0.193, 12),
      new THREE.MeshBasicMaterial({ toneMapped: false }),
      count,
    );
    this.lights.setColorAt(0, this.red);
    this.poles.frustumCulled = this.lights.frustumCulled = false;
    this.poles.count = this.lights.count = 0;
    group.add(this.poles, this.lights);
  }

  update(x: number, z: number, time: number) {
    if (Math.abs(time - this.lastUpdate) < 0.125) return;
    this.lastUpdate = time;
    let visible = 0;
    for (let i = 0; i < this.signals.length; i++) {
      const { edge, transform } = this.signals[i]!;
      const dx = edge.endX - x,
        dz = edge.endZ - z;
      if (dx * dx + dz * dz > 315 * 315) continue;
      const aspect = evaluateSignalAspect(this.graph.nodes[edge.toNodeIndex]!, edge, time);
      const slot = aspect === 'red' ? 1 : aspect === 'yellow' ? 0 : -1;
      this.circle.makeTranslation(-4.05, 5.463 + slot * 0.525, 0.258).premultiply(transform);
      this.poles.setMatrixAt(visible, transform);
      this.lights.setMatrixAt(visible, this.circle);
      this.lights.setColorAt(visible, slot === 1 ? this.red : slot === 0 ? this.amber : this.green);
      this.names?.show(i, visible);
      visible++;
    }
    this.names?.draw(visible);
    this.poles.count = this.lights.count = visible;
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
