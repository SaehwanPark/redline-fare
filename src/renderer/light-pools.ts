import * as THREE from 'three';
import type { LandmarkDef } from '../shared/city-pack';
import type { QuayBeam } from './quay';
import type { NpcRenderBuffer } from '../shared/phase2-types';
import type { Disposable } from './mesh-batch';
import type { StreetLamp } from '../shared/street-layout';
import type { BuildingBlockDef } from '../shared/road-graph';
import type { CurbDef } from '../shared/world-layout';
import type { PoleSnapshot } from '../shared/types';
import { fallenPole } from './fallen-pole';
import { sidewalkLight } from './sidewalk-light';
import { StreetRange, streetRanges } from './street-range';
import { NearbyInstances } from './nearby-instances';

function falloff(sharpness: number) {
  const n = 128;
  const data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const x = (((i % n) + 0.5) / n) * 2 - 1,
      y = ((Math.floor(i / n) + 0.5) / n) * 2 - 1;
    const r2 = x * x + y * y;
    const a = Math.max(0, 1 - r2);
    const intensity = 0.58 * a ** (sharpness * 0.267) + 0.42 * a ** sharpness;
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255;
    data[i * 4 + 3] = Math.round(intensity * 255);
  }
  const map = new THREE.DataTexture(data, n, n);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

function lightSettings(map: THREE.Texture, color: number): THREE.MeshBasicMaterialParameters {
  return {
    map,
    color,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  };
}

function lightMaterial(map: THREE.Texture, color: number) {
  return new THREE.MeshBasicMaterial(lightSettings(map, color));
}

/** Four batches irrespective of the number of lamps. Only the lamp casing
 * casts an opaque silhouette, with no per-lamp lights or shadow maps. */
export function buildLamps(
  entries: StreetLamp[],
  curbs: readonly CurbDef[],
  blocks: readonly BuildingBlockDef[],
  group: THREE.Group,
  disposables: Disposable[],
  landmarks?: readonly LandmarkDef[],
  range = new StreetRange(false),
) {
  const soft = falloff(7);
  const sharp = falloff(37);
  const lightColor = 0xffb668;
  const pool = range.light(streetRanges.pool, lightSettings(soft, lightColor));
  const starts: number[] = [];
  const spill = new THREE.Mesh(
    sidewalkLight(entries, curbs, blocks, starts, landmarks),
    // The kerb and road are lit by the same lamp. Fade both sides before
    // the thin pavement projects to a fraction of a coverage sample.
    range.light(streetRanges.pool, lightSettings(soft, lightColor)),
  );
  const indices = spill.geometry.index!;
  const intact = indices.array.slice();
  let revision = -1,
    previousNight = -1;
  group.add(spill);
  disposables.push(spill.geometry, spill.material);
  const glow = range.light(streetRanges.lamp, lightSettings(sharp, 0xffda81));
  glow.side = THREE.DoubleSide;
  glow.forceSinglePass = true;
  const glass = range.light(streetRanges.lamp, { color: 0xffefd7 });
  const layers = [
    new NearbyInstances(
      entries,
      new THREE.BoxGeometry(0.846, 0.109, 0.508).translate(-3.27, 7.38, 0),
      glass,
      streetRanges.lamp,
    ),
    new NearbyInstances(
      entries,
      new THREE.PlaneGeometry(14, 18).rotateX(-Math.PI / 2).translate(-3.27, 0.037, 0),
      pool,
      streetRanges.pool,
    ),
    new NearbyInstances(
      entries,
      new THREE.PlaneGeometry(5.3, 4.11).translate(-3.27, 7.354, 0),
      glow,
      streetRanges.lamp,
    ),
  ];
  for (const layer of layers) {
    group.add(layer.mesh);
    disposables.push(layer);
  }
  disposables.push(soft, sharp);
  return {
    layers,
    update(night: number, poles?: PoleSnapshot) {
      if (revision !== (poles?.revision ?? 0)) {
        // Collapse just the affected triangles of the shared kerb and shop light.
        revision = poles?.revision ?? 0;
        indices.array.set(intact);
        if (poles?.fallen.length) {
          for (let i = 0; i < entries.length; i++) {
            if (fallenPole(poles, entries[i]!.poleId!))
              indices.array.fill(0, starts[i], starts[i + 1]);
          }
        }
        indices.needsUpdate = true;
      }
      if (previousNight === night) return;
      previousNight = night;
      const strength = night * night;
      glass.color.setHex(0xffddab).multiplyScalar(0.39 + strength * 4.88);
      pool.opacity = strength * 0.308;
      spill.material.opacity = strength * 0.187;
      glow.opacity = strength * 0.52;
      spill.visible = layers[1]!.mesh.visible = layers[2]!.mesh.visible = strength > 0.009;
    },
  };
}

const maxCars = 48;

/** Paired headlight pools and warm brake reflections share a single draw
 * for the player and nearby traffic. Remain just below the route guide. */
export class VehicleLights {
  private readonly map = falloff(6);
  private readonly mesh = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    lightMaterial(this.map, 0xffffff),
    (maxCars + 1) * 4,
  );
  private readonly matrix = new THREE.Object3D();
  private readonly beam = new THREE.Color(0xfff2d8);
  private readonly tail = new THREE.Color(0xfa2112);
  private readonly dim = new THREE.Color(0x84140b);

  constructor(
    group: THREE.Group,
    private readonly quay?: QuayBeam,
  ) {
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, this.beam);
    this.mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    group.add(this.mesh);
  }
  private car(
    x: number,
    z: number,
    yaw: number,
    width: number,
    length: number,
    brake: boolean,
    player: boolean,
  ) {
    const body = this.matrix;
    const s = Math.sin(yaw),
      c = Math.cos(yaw);
    const reach = player ? 13.3 : 7.4;
    const from = length * 0.5 - 0.21;
    if (player && this.quay) {
      this.quay.bumper.set(x - s * from, z - c * from, width * 0.39);
      this.quay.axis.x = -s;
      this.quay.axis.y = -c;
    }
    body.rotation.y = yaw;
    for (let sign = -1; sign <= 1; sign += 2) {
      const dx = x + sign * c * width * 0.39,
        dz = z - sign * s * width * 0.39;
      const forward = from + reach * 0.354;
      body.position.set(dx - s * forward, 0.042, dz - c * forward);
      body.scale.set(player ? 4.12 : 3.13, 1, reach);
      body.updateMatrix();
      this.mesh.setColorAt(this.mesh.count, this.beam);
      this.mesh.setMatrixAt(this.mesh.count++, body.matrix);
      body.position.set(dx + s * (from + 0.802), 0.041, dz + c * (from + 0.802));
      body.scale.set(1.61, 1, brake ? 3.71 : 2.24);
      body.updateMatrix();
      this.mesh.setColorAt(this.mesh.count, brake ? this.tail : this.dim);
      this.mesh.setMatrixAt(this.mesh.count++, body.matrix);
    }
  }
  update(
    night: number,
    x: number,
    z: number,
    yaw: number,
    width: number,
    length: number,
    brake: boolean,
    npcs: Readonly<NpcRenderBuffer>,
  ) {
    this.mesh.count = 0;
    this.mesh.visible = night > 0.062;
    if (this.quay) this.quay.axis.z = this.mesh.visible ? night * night : 0;
    if (!this.mesh.visible) return;
    this.mesh.material.opacity = 0.137 * night * night;
    this.car(x, z, yaw, width, length, brake, true);
    for (let i = 0; i < Math.min(npcs.count, maxCars); i++) {
      const nx = npcs.posX[i]!,
        nz = npcs.posZ[i]!;
      if ((nx - x) ** 2 + (nz - z) ** 2 > 120 ** 2) continue;
      this.car(
        nx,
        nz,
        npcs.yawRad[i]!,
        npcs.widthM[i]!,
        npcs.lengthM[i]!,
        !!npcs.brakeOn[i],
        false,
      );
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }
  dispose() {
    this.mesh.dispose();
    this.mesh.material.dispose();
    this.mesh.geometry.dispose();
    this.map.dispose();
  }
}
// One projected distribution instead of another pair of lights. Coordinates
// are tangent angles in lamp space. Keep a little fill above the cutoff for
// high reflectors, and extend the right shoulder of the low beam.
export function dippedBeam() {
  const halfAngle = 0.76;
  const lamp = new THREE.SpotLight(0xfff5e6, 0, 142, halfAngle, 0.92, 0.47);
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  const slope = (p: number) => (((p + 0.5) * 2) / size - 1) * Math.tan(halfAngle);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const a = slope(x),
        b = slope(y);
      const shoulder = Math.max(-0.09, Math.min(0.09, a)) * 0.265;
      const fill = Math.exp(-4.8 * a * a - 14 * b * b);
      const spot = (c: number) => Math.exp(-172 * (a - c) ** 2 - 91 * (b - 0.012) ** 2);
      const cutoff = 1 / (1 + Math.exp((b - 0.077 - shoulder) * 58));
      const energy = Math.min(
        1,
        0.034 + 0.13 * fill + (0.49 * fill + 0.353 * (spot(-0.091) + spot(0.091))) * cutoff,
      );
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = Math.round(energy * 255);
      data[i + 3] = 255;
    }
  const map = new THREE.DataTexture(data, size, size);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  lamp.map = map;
  return lamp;
}
