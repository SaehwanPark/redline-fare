import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { VehicleSnapshot } from '../shared/types';
import { wheelMount, wheelHalfTrack, type VehiclePreset } from '../shared/presets';
import type { TrackPosition } from '../shared/circuit/track';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { uniform, attribute, vec3, vec4, mix, output } from 'three/tsl';
import type { RearReflection } from './circuit-asphalt';
import { HarunaLamps } from './haruna-lamps';
import type { OpponentShadows } from './opponent-shadows';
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

// Keep each wheel attached to its own axle under the interpolated chassis.
export class CircuitOpponent {
  private readonly chassis = new THREE.Group();
  readonly wheels = Array.from({ length: 4 }, () => new THREE.Bone());
  private readonly shell;
  private readonly lamps?: HarunaLamps;
  private readonly braking = uniform(0);
  private close = true;
  get wheelDetail() {
    return !this.chassis.visible ? 0 : this.close ? 2 : 1;
  }
  private readonly q = new THREE.Quaternion();
  private readonly end = new THREE.Vector3();
  constructor(
    scene: THREE.Scene,
    readonly car: RivalView,
    parts: Coachwork,
    color: number,
    night = false,
  ) {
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
    const stop = attribute('stopLight', 'float');
    if (night) {
      this.lamps = new HarunaLamps(scene);
      const start =
        pieces[0]!.getAttribute('position').count +
        pieces[1]!.getAttribute('position').count +
        pieces[2]!.getAttribute('position').count;
      mask.fill(-1, start, start + pieces[3]!.getAttribute('position').count);
      // Limit reflected headlights on light paint without dimming the lamp lenses.
      const bodyLight = output.rgb.div(output.rgb.mul(1.14).add(1));
      const tail = vec3(1, 0.016, 0.005).mul(this.braking);
      const head = vec3(1, 0.94, 0.78).mul(this.lamps.front);
      mat.outputNode = vec4(
        mix(mix(bodyLight, tail, stop.max(0)), head, stop.negate().max(0)),
        output.a,
      );
    } else mat.emissiveNode = vec3(1, 0.036, 0.012).mul(stop).mul(this.braking);
    this.shell = new THREE.Mesh(body, mat);
    for (const g of pieces) g.dispose();
    this.shell.receiveShadow = true;
    this.chassis.add(this.shell, ...this.wheels);
    scene.add(this.chassis);
  }
  update(
    player: THREE.Vector3,
    alpha: number,
    shadows: OpponentShadows,
    playerS = 0,
    glow = 0,
    rear?: RearReflection,
  ) {
    const { state: v, spec } = this.car,
      root = this.chassis;
    const p = v.position,
      last = v.prevPosition,
      a = v.prevRotation,
      b = v.rotation;
    root.position.set(last.x, last.y, last.z).lerp(this.end.set(p.x, p.y, p.z), alpha);
    const distance = root.position.distanceTo(player);
    root.visible = distance < 500;
    if (!root.visible) {
      if (this.lamps) this.lamps.beam.intensity = 0;
      rear?.clear();
      return;
    }
    root.quaternion.set(a.x, a.y, a.z, a.w).slerp(this.q.set(b.x, b.y, b.z, b.w), alpha);
    this.lamps?.update(this.car, root, distance, playerS, glow, rear);
    this.braking.value = v.brakingLightsOn ? 2.8 : 0.28;
    if (distance > 90) this.close = false;
    else if (distance < 78) this.close = true;
    for (let i = 0; i < 4; i++) {
      const w = v.wheels[i]!,
        front = i < 2,
        left = i % 2 === 0;
      const y = wheelMount(spec, i);
      const part = this.wheels[i]!;
      part.position.set(
        (left ? -1 : 1) * wheelHalfTrack(spec, i),
        y - (w.grounded ? w.suspensionLength : spec.suspension.restLengthM),
        front ? -spec.frontAxleZM : spec.rearAxleZM,
      );
      part.rotation.set(-w.spinAngleRad, w.steerAngleRad, 0, 'YXZ');
      if (left) part.rotateY(Math.PI);
    }
    shadows.add(root, this.car, distance);
  }
  dispose() {
    this.lamps?.dispose();
    this.chassis.removeFromParent();
    this.shell.geometry.dispose();
    this.shell.material.dispose();
  }
}
export async function createOpponent(
  scene: THREE.Scene,
  car: RivalView,
  slot: number,
  night = false,
  stock = false,
) {
  const parts = car.spec.track?.model
    ? (await import('./track-body')).trackBody(car.spec)
    : buildCoachwork(car.spec);
  return new CircuitOpponent(
    scene,
    car,
    parts,
    stock
      ? car.spec.bodyColorHex
      : [0xff6537, 0x2aabdd, 0xe5c042, 0x6bddb2, 0x916acb, 0xf7f7e8, 0x4472aa][slot % 7]!,
    night,
  );
}
