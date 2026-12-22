import * as THREE from 'three';
import type { CitySky } from './city-sky';
import { trafficFinish } from './traffic-finish';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, mix, vec3, vec2, texture, positionGeometry } from 'three/tsl';
import { fleetPlates } from './traffic-plates';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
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

function fleet(kind: Parameters<typeof trafficBody>[0], plates: THREE.Texture) {
  // Paint, glazing and hardware share a draw. An instance tint applies
  // only to painted metal, never to the lenses, glass or bright trim.
  const { shell, glazing, details, plate } = trafficBody(kind);
  const geo = mergeGeometries([shell, glazing, details, plate]);
  const painted = shell.getAttribute('position').count;
  const windows = glazing.getAttribute('position').count;
  const count = geo.getAttribute('position').count;
  const regions = new Float32Array(count * 3);
  for (let i = 0; i < painted; i++) regions[3 * i] = 1;
  for (let i = painted; i < painted + windows; i++) regions[3 * i + 1] = 1;
  for (let i = count - plate.getAttribute('position').count; i < count; i++) regions[3 * i + 2] = 1;
  geo.setAttribute('finishMask', new THREE.BufferAttribute(regions, 3));
  const tint = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  tint.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('carTint', tint);
  for (const source of [shell, glazing, details, plate]) source.dispose();
  const mat = new MeshStandardNodeMaterial();
  const masks = attribute('finishMask', 'vec3');
  const base = attribute('color', 'vec3');
  const color = attribute('carTint', 'vec4');
  const bus = kind === 'bus';
  const uv = positionGeometry.xy
    .add(vec2(0, bus ? 0.254 : 0.19))
    .div(bus ? vec2(0.162, -0.052) : vec2(0.213, -0.082))
    .add(0.5)
    .clamp(0, 1);
  const ink = texture(plates, vec2(uv.x, uv.y.add(color.w).div(capacity))).r;
  mat.colorNode = mix(
    base.mul(mix(vec3(1), color.rgb, masks.x)),
    vec3(0.008, 0.018, 0.046),
    ink.mul(masks.z),
  );
  mat.roughnessNode = mix(mix(0.375, 0.233, masks.x), 0.087, masks.y);
  mat.metalnessNode = mix(mix(0.302, 0.45, masks.x), 0.155, masks.y);
  return {
    paint: instances(geo, mat),
    tint,
    coat(sky: CitySky) {
      mat.outputNode = trafficFinish(sky, kind === 'bus');
    },
  };
}

/** One transform per vehicle, with independent pooled lamp and shadow layers. */
export class TrafficModels {
  private readonly plates = fleetPlates();
  private readonly cars = fleet('saloon', this.plates);
  private readonly hatches = fleet('hatch', this.plates);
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
  private readonly buses = fleet('bus', this.plates);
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
    new THREE.MeshBasicMaterial({ color: 0xf59e0b, vertexColors: true, toneMapped: false }),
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
    this.cars.paint,
    this.buses.paint,
    this.lamps,
    this.shadows,
    this.signals,
    this.brakes,
  ];
  private readonly lamp = new THREE.Matrix4();
  // Reuse the transforms, including under load when all the cars brake.
  private readonly stopSaloon = new THREE.Matrix4().makeTranslation(0, 0.406, 0.196);
  private readonly stopHatch = new THREE.Matrix4().makeTranslation(0, 0.406, 0.358);
  private readonly stopBus = new THREE.Matrix4().makeTranslation(0, 0.33, 0.503);
  private readonly leftTurn = new THREE.Matrix4()
    .makeRotationY(Math.PI)
    .setPosition(-0.338, -0.149, 0);
  private readonly rightTurn = new THREE.Matrix4().makeTranslation(0.338, -0.149, 0);
  private readonly leftBrake = new THREE.Matrix4().makeTranslation(-0.301, -0.036, 0);
  private readonly rightBrake = new THREE.Matrix4().makeTranslation(0.301, -0.036, 0);
  private readonly transform = new THREE.Object3D();
  private readonly color = new THREE.Color();
  constructor(group: THREE.Group) {
    group.add(...this.meshes);
  }

  coat(sky: CitySky) {
    this.cars.coat(sky);
    this.hatches.coat(sky);
    this.buses.coat(sky);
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
      this.color.setHex(npcs.colorHex[i]!);
      const id = npcs.id[i]!;
      this.color.toArray(fleet.tint.array, fleet.paint.count * 4);
      fleet.tint.array[fleet.paint.count * 4 + 3] = id;
      fleet.paint.setMatrixAt(fleet.paint.count++, t.matrix);
      this.lamps.setMatrixAt(this.lamps.count++, t.matrix);
      const blink = blinkOn ? npcs.blinkerCode[i]! : 0;
      if (npcs.brakeOn[i]) {
        const mount = bus
          ? this.stopBus
          : fleet === this.hatches
            ? this.stopHatch
            : this.stopSaloon;
        this.lamp.multiplyMatrices(t.matrix, mount);
        this.stop.setMatrixAt(this.stop.count++, this.lamp);
      }
      if (blink || npcs.brakeOn[i]) {
        for (let side = -1; side <= 1; side += 2) {
          if (blink & (side === -1 ? 1 : 2)) {
            this.lamp.multiplyMatrices(t.matrix, side < 0 ? this.leftTurn : this.rightTurn);
            this.signals.setMatrixAt(this.signals.count++, this.lamp);
          }
          if (npcs.brakeOn[i]) {
            this.lamp.multiplyMatrices(t.matrix, side < 0 ? this.leftBrake : this.rightBrake);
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
    this.cars.tint.needsUpdate = true;
    this.hatches.tint.needsUpdate = true;
    this.buses.tint.needsUpdate = true;
    for (let i = 0; i < this.meshes.length; i++) {
      const mesh = this.meshes[i]!;
      mesh.instanceMatrix.needsUpdate = true;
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
    this.plates.dispose();
    this.blob.dispose();
  }
}
