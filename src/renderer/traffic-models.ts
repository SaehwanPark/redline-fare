import * as THREE from 'three';
import {
  NPC_ARCHETYPE_CODES as code,
  MAX_NPC_SLOTS as capacity,
  type NpcRenderBuffer,
} from '../shared/phase2-types';
import { createBlobShadowTexture } from './textures';
import { trafficBody, runningLights, trafficWheel, trafficSignal } from './traffic-coachwork';

function instances(geo: THREE.BufferGeometry, mat: THREE.Material, slots = capacity) {
  const mesh = new THREE.InstancedMesh(geo, mat, slots);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  return mesh;
}

function fleet(kind: Parameters<typeof trafficBody>[0]) {
  const { shell, details } = trafficBody(kind);
  const paint = instances(
    shell,
    new THREE.MeshStandardMaterial({ roughness: 0.26, metalness: 0.4, vertexColors: true }),
  );
  paint.setColorAt(0, new THREE.Color());
  const trim = instances(
    details,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.255, metalness: 0.28 }),
  );
  return { paint, trim };
}

/** One transform per vehicle, with independent pooled lamp and shadow layers. */
export class TrafficModels {
  private readonly cars = fleet('saloon');
  private readonly hatches = fleet('hatch');
  private readonly wheels = instances(
    trafficWheel(),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.49 }),
    capacity * 4,
  );
  private readonly spin = new Float64Array(capacity);
  private readonly lastX = new Float64Array(capacity);
  private readonly lastZ = new Float64Array(capacity);
  private readonly seen = new Int32Array(capacity);
  private frame = 0;
  private readonly buses = fleet('bus');
  private readonly lenses = new THREE.MeshBasicMaterial({ vertexColors: true });
  private readonly lamps = instances(runningLights(), this.lenses);
  private readonly blob = createBlobShadowTexture(true);
  private readonly shadows = instances(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: this.blob,
      transparent: true,
      depthWrite: false,
      opacity: 0.94,
    }),
  );
  private readonly signals = instances(
    trafficSignal(true),
    new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    capacity * 2,
  );
  private readonly brakes = instances(
    trafficSignal(false),
    new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    capacity * 2,
  );
  private readonly stop = instances(
    new THREE.BoxGeometry(0.224, 0.024, 0.006),
    new THREE.MeshBasicMaterial({ color: 0xff3222, toneMapped: false }),
  );
  private readonly meshes = [
    this.stop,
    this.wheels,
    this.hatches.paint,
    this.hatches.trim,
    this.cars.paint,
    this.cars.trim,
    this.buses.paint,
    this.buses.trim,
    this.lamps,
    this.shadows,
    this.signals,
    this.brakes,
  ];
  private readonly lamp = new THREE.Matrix4();
  private readonly transform = new THREE.Object3D();
  private readonly color = new THREE.Color();
  constructor(group: THREE.Group) {
    group.add(...this.meshes);
  }

  update(npcs: Readonly<NpcRenderBuffer>, blinkOn: boolean, night: number) {
    this.lenses.color.setScalar(0.659 + 1.417 * night);
    const t = this.transform;
    this.frame++;
    for (let i = 0; i < this.meshes.length; i++) this.meshes[i]!.count = 0;
    const count = Math.min(capacity, npcs.count);
    for (let i = 0; i < count; i++) {
      const x = npcs.posX[i]!,
        y = npcs.posY[i]!,
        z = npcs.posZ[i]!;
      const yaw = npcs.yawRad[i]!,
        w = npcs.widthM[i]!,
        h = npcs.heightM[i]!,
        l = npcs.lengthM[i]!;
      const kind = npcs.archetypeCode[i]!;
      const bus = kind === code.heavy;
      const fleet = bus
        ? this.buses
        : kind === code.hesitant || kind === code.double_parked
          ? this.hatches
          : this.cars;
      t.rotation.set(0, yaw, npcs.rollOffsetRad[i]!, 'YXZ');
      t.position.set(x, y, z);
      t.scale.set(w, h, l);
      t.updateMatrix();
      fleet.paint.setColorAt(fleet.paint.count, this.color.setHex(npcs.colorHex[i]!));
      fleet.paint.setMatrixAt(fleet.paint.count++, t.matrix);
      fleet.trim.setMatrixAt(fleet.trim.count++, t.matrix);
      this.lamps.setMatrixAt(this.lamps.count++, t.matrix);
      const blink = blinkOn ? npcs.blinkerCode[i]! : 0;
      if (npcs.brakeOn[i]) {
        const end = bus ? 0.503 : fleet === this.hatches ? 0.358 : 0.196;
        this.lamp.makeTranslation(0, bus ? 0.33 : 0.406, end).premultiply(t.matrix);
        this.stop.setMatrixAt(this.stop.count++, this.lamp);
      }
      if (blink || npcs.brakeOn[i]) {
        for (let side = -1; side <= 1; side += 2) {
          if (blink & (side === -1 ? 1 : 2)) {
            this.lamp.makeTranslation(0.422 * side, -0.074, 0).premultiply(t.matrix);
            this.signals.setMatrixAt(this.signals.count++, this.lamp);
          }
          if (npcs.brakeOn[i]) {
            this.lamp.makeTranslation(0.301 * side, -0.036, 0).premultiply(t.matrix);
            this.brakes.setMatrixAt(this.brakes.count++, this.lamp);
          }
        }
      }
      t.rotation.set(0, yaw, 0, 'YXZ');
      t.position.set(x, y - h * 0.5 + 0.032, z);
      t.scale.set(w * 1.38, 1, l * 1.21);
      t.updateMatrix();
      this.shadows.setMatrixAt(this.shadows.count++, t.matrix);

      const sin = Math.sin(yaw),
        cos = Math.cos(yaw),
        radius = h * (bus ? 0.144 : 0.217);
      // Track the stable simulation slot, not the compacted instance index.
      // A new car in a recycled slot starts at rest, without a jump in phase.
      const id = npcs.id[i]!;
      const distance = (this.lastX[id]! - x) * sin + (this.lastZ[id]! - z) * cos;
      const angle =
        this.frame > 1 && this.seen[id] === this.frame - 1 && Math.abs(distance) < 6
          ? (this.spin[id]! + distance / radius) % (Math.PI * 2)
          : 0;
      this.spin[id] = angle;
      this.lastX[id] = x;
      this.lastZ[id] = z;
      this.seen[id] = this.frame;
      const track = w * 0.495 - radius * 0.31;
      t.scale.setScalar(radius);
      for (let k = 0; k < 4; k++) {
        const side = k % 2 ? 1 : -1,
          axle = l * (k < 2 ? -0.312 : 0.3);
        t.position.set(
          x + side * track * cos + axle * sin,
          y - h * 0.5 + radius,
          z - side * track * sin + axle * cos,
        );
        t.rotation.set(-angle * side, yaw + (side < 0 ? Math.PI : 0), 0, 'YXZ');
        t.updateMatrix();
        this.wheels.setMatrixAt(this.wheels.count++, t.matrix);
      }
    }
    for (let i = 0; i < this.meshes.length; i++) {
      const mesh = this.meshes[i]!;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  get bodyCount() {
    return this.cars.paint.count + this.hatches.paint.count + this.buses.paint.count;
  }

  dispose() {
    for (const mesh of this.meshes) {
      mesh.dispose();
      mesh.geometry.dispose();
      if (!Array.isArray(mesh.material)) mesh.material.dispose();
    }
    this.blob.dispose();
  }
}
