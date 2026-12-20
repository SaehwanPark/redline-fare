import * as THREE from 'three';
import { MAX_NPC_SLOTS as capacity, type NpcRenderBuffer } from '../shared/phase2-types';
import { MeshBatch } from './mesh-batch';
import { createBlobShadowTexture } from './textures';
import { loft } from './vehicle-coachwork';

const glass = 0x30455a,
  dark = 0x191f29;

// Built in units of vehicle width, height and length. Origin matches the
// traffic snapshot's centre, including buses and the low-slung lane changer.
function model(bus: boolean) {
  const shell = new MeshBatch(),
    details = new MeshBatch();
  if (bus) {
    shell.box(0xffffff, [1, 0.82, 0.994], [0, 0.04, 0], 0.028);
    details.box(0x99b6c2, [0.8, 0.045, 0.41], [0, 0.468, 0.035]);
    details.box(glass, [0.94, 0.37, 0.998], [0, 0.172, 0]);
    details.box(0x303947, [0.83, 0.074, 1.003], [0, 0.393, 0]);
    details.box(0xf5ac3f, [0.45, 0.032, 1.006], [0, 0.392, 0]);
    for (let i = 0; i < 8; i++)
      details.box(glass, [1.002, 0.335, 0.103], [0, 0.17, -0.421 + i * 0.12]);
    for (const [y, color] of [
      [-0.064, 0x2569a2],
      [-0.129, 0xdb5e40],
    ] as const)
      details.box(color, [1.003, 0.053, 0.99], [0, y, 0]);
  } else {
    loft(
      shell,
      0xffffff,
      [-0.37, 0.47, -0.47, 0.48, 0.059],
      [-0.259, 0.5, -0.499, 0.5, 0.047],
      [0.057, 0.488, -0.485, 0.48, 0.066],
      [0.098, 0.438, -0.31, 0.336, 0.04],
    );
    loft(details, glass, [0.094, 0.444, -0.306, 0.33, 0.052], [0.428, 0.35, -0.119, 0.205, 0.045]);
    shell.box(0xffffff, [0.704, 0.053, 0.324], [0, 0.438, 0.044], 0.024);
    details.box(dark, [0.793, 0.3, 0.016], [0, 0.24, 0.035]);
    details.box(0xe2e8ef, [0.212, 0.088, 0.018], [0, -0.191, 0.499]);
    details.box(dark, [0.44, 0.106, 0.027], [0, -0.16, -0.498]);
  }
  const dy = bus ? 0.144 : 0.217;
  for (const side of [-1, 1]) {
    for (const axle of [-0.312, 0.3]) {
      const radiusZ = dy * (bus ? 0.33 : 0.34);
      for (const [r, x, col] of [
        [1, 0.445, 0x11151b],
        [0.51, 0.453, 0xadb6bf],
      ] as const) {
        details.add(
          new THREE.CylinderGeometry(1, 1, 0.122, 12)
            .rotateZ(Math.PI / 2)
            .scale(1, dy * r, radiusZ * r)
            .translate(side * x, dy - 0.5, axle),
          col,
        );
      }
    }
  }
  details.box(dark, [0.897, 0.077, 1.002], [0, -0.315, 0]);
  return { shell: shell.build(), details: details.build() };
}

function runningLights() {
  const bulbs = new MeshBatch();
  for (const side of [-1, 1]) {
    bulbs.box(0xa52318, [0.183, 0.09, 0.011], [side * 0.33, -0.058, 0.498]);
    bulbs.box(0xfff8d9, [0.198, 0.093, 0.024], [side * 0.32, -0.055, -0.495]);
  }
  return bulbs.build();
}

function instances(geo: THREE.BufferGeometry, mat: THREE.Material, slots = capacity) {
  const mesh = new THREE.InstancedMesh(geo, mat, slots);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  return mesh;
}

function fleet(bus: boolean) {
  const { shell, details } = model(bus);
  const paint = instances(
    shell,
    new THREE.MeshStandardMaterial({ roughness: 0.36, metalness: 0.23 }),
  );
  paint.setColorAt(0, new THREE.Color());
  const trim = instances(
    details,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.14 }),
  );
  return { paint, trim };
}

/** One transform per vehicle, with independent pooled lamp and shadow layers. */
export class TrafficModels {
  private readonly cars = fleet(false);
  private readonly buses = fleet(true);
  private readonly lenses = new THREE.MeshBasicMaterial({ vertexColors: true });
  private readonly lamps = instances(runningLights(), this.lenses);
  private readonly blob = createBlobShadowTexture();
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
    new THREE.BoxGeometry(0.269, 0.152, 0.098),
    new THREE.MeshBasicMaterial({ color: 0xf59e0b }),
    capacity * 2,
  );
  private readonly brakes = instances(
    new THREE.BoxGeometry(0.29, 0.118, 0.076),
    new THREE.MeshBasicMaterial({ color: 0xff3320 }),
    capacity * 2,
  );
  private readonly meshes = [
    this.cars.paint,
    this.cars.trim,
    this.buses.paint,
    this.buses.trim,
    this.lamps,
    this.shadows,
    this.signals,
    this.brakes,
  ];
  private readonly transform = new THREE.Object3D();
  private readonly color = new THREE.Color();
  constructor(group: THREE.Group) {
    group.add(...this.meshes);
  }

  update(npcs: Readonly<NpcRenderBuffer>, blinkOn: boolean, night: number) {
    this.lenses.color.setScalar(0.659 + 1.417 * night);
    const t = this.transform;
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
      const fleet = npcs.archetypeCode[i] === 1 ? this.buses : this.cars;
      t.rotation.set(0, yaw, npcs.rollOffsetRad[i]!, 'YXZ');
      t.position.set(x, y, z);
      t.scale.set(w, h, l);
      t.updateMatrix();
      fleet.paint.setColorAt(fleet.paint.count, this.color.setHex(npcs.colorHex[i]!));
      fleet.paint.setMatrixAt(fleet.paint.count++, t.matrix);
      fleet.trim.setMatrixAt(fleet.trim.count++, t.matrix);
      this.lamps.setMatrixAt(this.lamps.count++, t.matrix);
      t.rotation.set(0, yaw, 0, 'YXZ');
      t.position.set(x, 0.032, z);
      t.scale.set(w * 1.38, 1, l * 1.21);
      t.updateMatrix();
      this.shadows.setMatrixAt(this.shadows.count++, t.matrix);

      const blink = blinkOn ? npcs.blinkerCode[i]! : 0;
      if (!blink && !npcs.brakeOn[i]) continue;
      const sin = Math.sin(yaw),
        cos = Math.cos(yaw);
      const rearX = x + sin * (l * 0.5 + 0.017),
        rearZ = z + cos * (l * 0.5 + 0.017);
      t.scale.set(1, 1, 1);
      for (let side = -1; side <= 1; side += 2) {
        if ((blink & (side === -1 ? 1 : 2)) !== 0) {
          t.position.set(
            rearX + side * cos * w * 0.437,
            y - h * 0.102,
            rearZ - side * sin * w * 0.437,
          );
          t.updateMatrix();
          this.signals.setMatrixAt(this.signals.count++, t.matrix);
        }
        if (npcs.brakeOn[i]) {
          t.position.set(
            rearX + side * cos * w * 0.296,
            y - h * 0.046,
            rearZ - side * sin * w * 0.296,
          );
          t.updateMatrix();
          this.brakes.setMatrixAt(this.brakes.count++, t.matrix);
        }
      }
    }
    for (let i = 0; i < this.meshes.length; i++) {
      const mesh = this.meshes[i]!;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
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
