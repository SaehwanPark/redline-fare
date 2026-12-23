import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { VehicleSnapshot } from '../shared/types';
import type { VehiclePreset } from '../shared/presets';
import type { TrackPosition } from '../shared/circuit/track';
import { CircuitShadow } from './circuit-shadow';
import { buildWheel, tyreRadius } from './alloy-wheel';
import { createBlobShadowTexture } from './textures';
import { buildCoachwork } from './vehicle-coachwork';
import type { MeshBatch, Point } from './mesh-batch';

export interface RivalView {
  readonly spec: Readonly<VehiclePreset>;
  readonly state: Readonly<VehicleSnapshot>;
  readonly loc: TrackPosition;
}
interface Panel {
  panel: MeshBatch;
  pivot: Point;
}
type Coachwork = ReturnType<typeof buildCoachwork> & { wing?: Panel; vents?: Panel[] };

function paint(part: MeshBatch, tint: number) {
  const geometry = part.build(),
    colors = geometry.getAttribute('color');
  const c = new THREE.Color(tint);
  for (let i = 0; i < colors.count; i++)
    colors.setXYZ(i, colors.getX(i) * c.r, colors.getY(i) * c.g, colors.getZ(i) * c.b);
  return geometry;
}

// Consolidate fixed panels at scene creation. Four wheel transforms share a draw.
export class CircuitOpponent {
  private readonly chassis = new THREE.Group();
  private readonly wheels;
  private readonly shell;
  private readonly brakes;
  private readonly shadow = new CircuitShadow();
  private readonly decal;
  private readonly part = new THREE.Object3D();
  private readonly q = new THREE.Quaternion();
  private readonly end = new THREE.Vector3();
  constructor(
    scene: THREE.Scene,
    readonly car: RivalView,
    parts: Coachwork,
    color: number,
  ) {
    const spec = car.spec;
    const pieces = [
      paint(parts.paint, color),
      paint(parts.glass, 0x244760),
      parts.trim.build(),
      paint(parts.heads, 0xfffacd),
      parts.reverse.build(),
      parts.hazards.build(),
    ];
    if (parts.wing)
      pieces.push(
        parts.wing.panel
          .build()
          .rotateX(-0.37)
          .translate(...parts.wing.pivot),
      );
    if (parts.vents)
      for (const v of parts.vents) pieces.push(v.panel.build().translate(...v.pivot));
    this.shell = new THREE.Mesh(
      mergeGeometries(pieces),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.25 }),
    );
    for (const g of pieces) g.dispose();
    this.shell.receiveShadow = true;
    this.brakes = new THREE.Mesh(
      parts.brakes.build(),
      new THREE.MeshBasicMaterial({ color: 0xbf1510, toneMapped: false }),
    );
    this.wheels = new THREE.InstancedMesh(
      buildWheel(spec.id),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.57 }),
      4,
    );
    this.wheels.frustumCulled = false;
    this.wheels.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.chassis.add(this.shell, this.brakes, this.wheels);
    this.decal = new THREE.Mesh(
      this.shadow.geometry,
      new THREE.MeshBasicMaterial({
        transparent: true,
        depthWrite: false,
        opacity: 0.52,
        map: createBlobShadowTexture(),
      }),
    );
    this.decal.scale.set(spec.halfWidthM * 2.8, 1, spec.halfLengthM * 2.48);
    scene.add(this.chassis, this.decal);
  }
  update(player: THREE.Vector3, alpha: number) {
    const { state: v, spec, loc } = this.car,
      root = this.chassis;
    const p = v.position,
      last = v.prevPosition,
      a = v.prevRotation,
      b = v.rotation;
    root.position.set(last.x, last.y, last.z).lerp(this.end.set(p.x, p.y, p.z), alpha);
    root.visible = this.decal.visible = root.position.distanceToSquared(player) < 500 ** 2;
    if (!root.visible) return;
    root.quaternion.set(a.x, a.y, a.z, a.w).slerp(this.q.set(b.x, b.y, b.z, b.w), alpha);
    this.brakes.material.color.setHex(v.brakingLightsOn ? 0xff5135 : 0x96110b);
    const scale = spec.wheelRadiusM / tyreRadius;
    for (let i = 0; i < 4; i++) {
      const w = v.wheels[i]!,
        front = i < 2,
        left = i % 2 === 0;
      const y =
        -spec.halfHeightM +
        (spec.track?.model ? 0.28 + (front ? spec.track.frontDropM : spec.track.rearDropM) : 0.08);
      this.part.position.set(
        (left ? -1 : 1) * spec.halfTrackM,
        y - (w.grounded ? w.suspensionLength : spec.suspension.restLengthM),
        front ? -spec.frontAxleZM : spec.rearAxleZM,
      );
      this.part.rotation.set(-w.spinAngleRad, w.steerAngleRad, 0, 'YXZ');
      if (left) this.part.rotateY(Math.PI);
      this.part.scale.set(1, scale, scale);
      this.part.updateMatrix();
      this.wheels.setMatrixAt(i, this.part.matrix);
    }
    this.wheels.instanceMatrix.needsUpdate = true;
    this.shadow.update(this.decal, root, loc);
  }
  dispose() {
    this.chassis.removeFromParent();
    this.decal.removeFromParent();
    this.decal.material.map?.dispose();
    this.wheels.dispose();
    for (const mesh of [this.shell, this.brakes, this.wheels, this.decal]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}
export async function createOpponent(scene: THREE.Scene, car: RivalView, slot: number) {
  const parts = car.spec.track?.model
    ? (await import('./track-body')).trackBody(car.spec)
    : buildCoachwork(car.spec);
  return new CircuitOpponent(
    scene,
    car,
    parts,
    [0xff6537, 0x2aabdd, 0xe5c042, 0x6bddb2, 0x916acb, 0xf7f7e8, 0x4472aa][slot % 7]!,
  );
}
