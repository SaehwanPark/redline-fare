import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { VehicleSnapshot } from '../shared/types';
import type { VehiclePreset } from '../shared/presets';
import type { TrackPosition } from '../shared/circuit/track';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { uniform, attribute, vec3 } from 'three/tsl';
import type { OpponentShadows } from './opponent-shadows';
import { buildWheel, tyreRadius } from './alloy-wheel';
import { trafficWheel } from './traffic-coachwork';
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
  private readonly braking = uniform(0);
  private readonly near;
  private readonly far = trafficWheel().scale(tyreRadius, tyreRadius, tyreRadius);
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
    const lamps = paint(parts.brakes, 0x6d0e07);
    pieces.push(lamps);
    const body = mergeGeometries(pieces);
    const mask = new Float32Array(body.getAttribute('position').count);
    mask.fill(1, mask.length - lamps.getAttribute('position').count);
    body.setAttribute('stopLight', new THREE.BufferAttribute(mask, 1));
    const mat = new MeshStandardNodeMaterial({
      vertexColors: true,
      roughness: 0.38,
      metalness: 0.25,
    });
    mat.emissiveNode = vec3(1, 0.036, 0.012).mul(attribute('stopLight', 'float')).mul(this.braking);
    this.shell = new THREE.Mesh(body, mat);
    for (const g of pieces) g.dispose();
    this.shell.receiveShadow = true;
    this.near = buildWheel(spec.id);
    this.wheels = new THREE.InstancedMesh(
      this.near,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.57 }),
      4,
    );
    this.wheels.frustumCulled = false;
    this.wheels.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.chassis.add(this.shell, this.wheels);
    scene.add(this.chassis);
  }
  update(player: THREE.Vector3, alpha: number, shadows: OpponentShadows) {
    const { state: v, spec } = this.car,
      root = this.chassis;
    const p = v.position,
      last = v.prevPosition,
      a = v.prevRotation,
      b = v.rotation;
    root.position.set(last.x, last.y, last.z).lerp(this.end.set(p.x, p.y, p.z), alpha);
    const distance = root.position.distanceTo(player);
    root.visible = distance < 500;
    if (!root.visible) return;
    root.quaternion.set(a.x, a.y, a.z, a.w).slerp(this.q.set(b.x, b.y, b.z, b.w), alpha);
    this.braking.value = v.brakingLightsOn ? 2.8 : 0.28;
    if (distance > 90) this.wheels.geometry = this.far;
    else if (distance < 78) this.wheels.geometry = this.near;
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
    shadows.add(root, this.car, distance);
  }
  dispose() {
    this.chassis.removeFromParent();
    this.wheels.dispose();
    this.near.dispose();
    this.far.dispose();
    this.wheels.material.dispose();
    this.shell.geometry.dispose();
    this.shell.material.dispose();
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
