import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshBatch, type Point } from './mesh-batch';
import type { WaitingPlace } from './boarding';
import type { CurbZoneVisual } from '../shared/phase2-types';
import { sidewalk } from '../shared/street-border';
import { createBlobShadowTexture } from './textures';

// One skin and one material. The hand, elbow and chin rotate around their
// own joints. Their bind positions are in metres above the sidewalk.
const chin: Point = [0, 1.504, 0];
const shoulder: Point = [-0.191, 1.397, 0];
const elbow: Point = [-0.384, 1.23, 0.16];
const wrist: Point = [-0.485, 1.481, 0.223];
const looks = [
  [0xd6a281, 0x482a22, 0xb9412b, 0x87251c, 0xf0e3c1],
  [0x9f6241, 0x231925, 0xffb832, 0xcd6a1e, 0xfff4d5],
  [0xe8b798, 0x2e2024, 0x5bc8c4, 0x236375, 0xffda71],
] as const;

function model() {
  const body = new MeshBatch(),
    head = new MeshBatch(),
    sleeve = new MeshBatch(),
    arm = new MeshBatch(),
    hand = new MeshBatch();
  const [skin, hair, coat, shade, scarf] = looks[0];
  const fabric = 0x273d56,
    denim = 0x202e45,
    sole = 0xe2ded0,
    trim = 0x172433;
  function oval(g: MeshBatch, color: number, p: Point, r: Point) {
    g.add(new THREE.SphereGeometry(1, 12, 8).scale(...r).translate(...p), color);
  }
  function limb(g: MeshBatch, color: number, a: Point, b: Point, r1: number, r2: number) {
    const from = new THREE.Vector3(...a);
    const axis = new THREE.Vector3(...b).sub(from);
    const mid = from.addScaledVector(axis, 0.5);
    const tube = new THREE.CylinderGeometry(r2, r1, axis.length(), 10);
    tube.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize()),
    );
    g.add(tube.translate(mid.x, mid.y, mid.z), color);
  }
  function silhouette(g: MeshBatch, color: number, depth: number, rows: number[][]) {
    const profile = rows.map(([height, radius]) => new THREE.Vector2(radius!, height!));
    g.add(new THREE.LatheGeometry(profile, 16).scale(1, 1, depth), color);
  }
  for (const side of [-1, 1]) {
    const toe: Point = [side * 0.137, 0.041, side * 0.079 + 0.052];
    const ankle: Point = [toe[0], 0.125, toe[2] - 0.064];
    const knee: Point = [side * 0.115, 0.527, 0.03 + side * 0.069];
    const hip: Point = [side * 0.096, 0.914, 0];
    body.box(sole, [0.117, 0.037, 0.279], [toe[0], 0.0185, toe[2]], 0.017);
    oval(body, trim, [toe[0], 0.062, toe[2]], [0.061, 0.057, 0.138]);
    limb(body, trim, [toe[0], 0.048, ankle[2]], ankle, 0.062, 0.054);
    limb(body, denim, ankle, knee, 0.055, 0.08);
    limb(
      body,
      fabric,
      [ankle[0], 0.14, ankle[2]],
      [ankle[0], 0.177, ankle[2] + 0.003],
      0.059,
      0.061,
    );
    oval(body, denim, knee, [0.08, 0.077, 0.08]);
    limb(body, denim, knee, hip, 0.08, 0.108);
    for (let j = 0; j < 3; j++)
      body.box(
        sole,
        [0.065, 0.007, 0.009],
        [toe[0], 0.121 - j * 0.005, toe[2] - 0.004 + j * 0.019],
      );
  }
  silhouette(body, coat, 0.737, [
    [0.787, 0],
    [0.796, 0.233],
    [0.821, 0.232],
    [1.043, 0.175],
    [1.08, 0.165],
    [1.118, 0.175],
    [1.342, 0.221],
    [1.416, 0.207],
    [1.478, 0.109],
    [1.48, 0],
  ]);
  silhouette(body, shade, 0.731, [
    [1.049, 0.179],
    [1.082, 0.176],
  ]);
  limb(body, skin, [0, 1.399, 0], chin, 0.073, 0.068);
  oval(body, shade, [0, 1.432, -0.069], [0.203, 0.096, 0.139]);
  oval(body, scarf, [0, 1.463, 0.026], [0.141, 0.066, 0.136]);
  limb(body, scarf, [0, 1.31, 0.146], [0, 1.452, 0.088], 0.031, 0.078);
  limb(body, shade, [0, 0.801, 0.171], [0, 1.079, 0.126], 0.009, 0.009);
  limb(body, shade, [0, 1.079, 0.125], [0, 1.359, 0.164], 0.009, 0.009);
  for (let i = 0; i < 4; i++) {
    const y = 0.887 + i * 0.139;
    oval(body, 0xcbb889, [0, y, 0.132 + Math.abs(1.081 - y) * 0.16], [0.012, 0.012, 0.012]);
  }
  // Shoulder strap, leather satchel, flap, clasp and piping.
  const leather = 0x663a2c;
  limb(body, leather, [-0.155, 1.438, 0.102], [0.213, 1.018, 0.162], 0.022, 0.021);
  body.box(0x43251e, [0.229, 0.219, 0.113], [0.202, 0.907, 0.167], 0.036);
  body.box(leather, [0.232, 0.105, 0.048], [0.202, 0.964, 0.218], 0.018);
  body.box(0xdab071, [0.036, 0.041, 0.011], [0.202, 0.92, 0.244], 0.005);
  // The free arm holds a phone away from the bag.
  const other: Point = [0.187, 1.391, 0],
    fold: Point = [0.271, 1.132, 0.06];
  const grip: Point = [0.164, 1.189, 0.28];
  oval(body, coat, other, [0.088, 0.086, 0.087]);
  limb(body, coat, other, fold, 0.084, 0.068);
  oval(body, coat, fold, [0.068, 0.07, 0.069]);
  limb(body, coat, fold, grip, 0.068, 0.051);
  oval(body, skin, [0.132, 1.194, 0.296], [0.057, 0.045, 0.039]);
  body.box(trim, [0.079, 0.15, 0.017], [0.107, 1.232, 0.311], 0.007);
  body.box(0x98e9ff, [0.064, 0.122, 0.003], [0.107, 1.236, 0.301]);
  body.box(0xa6b9ca, [0.024, 0.025, 0.002], [0.126, 1.287, 0.321]);
  // Bent elbow, knitted cuff, palm, separate fingers and thumb.
  oval(sleeve, coat, shoulder, [0.083, 0.085, 0.082]);
  limb(sleeve, coat, shoulder, elbow, 0.085, 0.069);
  oval(sleeve, shade, elbow, [0.071, 0.071, 0.072]);
  limb(arm, coat, elbow, wrist, 0.073, 0.053);
  limb(arm, shade, [-0.474, 1.447, 0.216], wrist, 0.057, 0.051);
  oval(hand, skin, [-0.497, 1.526, 0.228], [0.045, 0.071, 0.027]);
  for (let i = 0; i < 4; i++) {
    const x = -0.527 + i * 0.019;
    limb(
      hand,
      skin,
      [x, 1.563, 0.229],
      [x + (i - 2) * 0.008 - 0.009, 1.656 - 0.013 * Math.abs(i - 2), 0.228],
      0.011,
      0.008,
    );
  }
  limb(hand, skin, [-0.466, 1.515, 0.239], [-0.43, 1.563, 0.248], 0.016, 0.011);
  // Face profile, ears, brow, fringe and a tied-back silhouette.
  silhouette(head, skin, 1.08, [
    [1.505, 0],
    [1.515, 0.057],
    [1.556, 0.083],
    [1.601, 0.092],
    [1.677, 0.092],
    [1.716, 0.059],
    [1.72, 0],
  ]);
  oval(head, hair, [0, 1.648, -0.033], [0.108, 0.124, 0.106]);
  oval(head, hair, [0.009, 1.681, -0.137], [0.078, 0.075, 0.077]);
  oval(head, hair, [-0.036, 1.702, 0.045], [0.079, 0.047, 0.059]);
  oval(head, hair, [0.048, 1.697, 0.038], [0.062, 0.05, 0.053]);
  for (const s of [-1, 1]) {
    oval(head, skin, [s * 0.091, 1.599, 0.002], [0.014, 0.026, 0.016]);
    oval(head, hair, [s * 0.092, 1.634, 0.019], [0.014, 0.056, 0.025]);
    oval(head, hair, [s * 0.036, 1.613, 0.092], [0.012, 0.005, 0.006]);
    limb(head, hair, [s * 0.018, 1.634, 0.098], [s * 0.057, 1.634, 0.08], 0.005, 0.003);
  }
  oval(head, skin, [0, 1.593, 0.099], [0.014, 0.023, 0.014]);
  oval(head, 0x914745, [0, 1.558, 0.09], [0.023, 0.005, 0.004]);
  const pieces = [body, head, sleeve, arm, hand].map((p, i) => {
    const geo = p.build(),
      n = geo.getAttribute('position').count;
    const ids = new Uint16Array(n * 4),
      weights = new Float32Array(n * 4);
    for (let v = 0; v < n; v++) {
      ids[v * 4] = i;
      weights[v * 4] = 1;
    }
    geo.setAttribute('skinIndex', new THREE.BufferAttribute(ids, 4));
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
    return geo;
  });
  const geometry = mergeGeometries(pieces);
  for (const p of pieces) p.dispose();
  return geometry;
}

// Cache only the variant colours. Changing pick-up never creates a new
// geometry, pipeline, skeleton or per-frame attribute buffer.
function wardrobes(geo: THREE.BufferGeometry) {
  const color = geo.getAttribute('color');
  const keys = looks[0].map((c) => new THREE.Color(c));
  const pixel = new THREE.Color();
  return looks.map((row) => {
    const palette = row.map((c) => new THREE.Color(c));
    const colors = new Float32Array(color.count * 3);
    for (let i = 0; i < color.count; i++) {
      pixel.fromBufferAttribute(color, i);
      const k = keys.findIndex(
        (c) => Math.abs(c.r - pixel.r) + Math.abs(c.g - pixel.g) + Math.abs(c.b - pixel.b) < 1e-5,
      );
      (palette[k] ?? pixel).toArray(colors, i * 3);
    }
    return colors;
  });
}

function joint(parent: THREE.Object3D, center: Point, origin: Point = [0, 0, 0]) {
  const bone = new THREE.Bone();
  bone.position.set(center[0] - origin[0], center[1] - origin[1], center[2] - origin[2]);
  parent.add(bone);
  return bone;
}

export class WaitingPassenger {
  private readonly figure = new THREE.SkinnedMesh(
    model(),
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.79,
      transparent: true,
    }),
  );
  private readonly clothes = wardrobes(this.figure.geometry);
  private readonly root = joint(this.figure, [0, 0, 0]);
  private readonly face = joint(this.root, chin);
  private readonly reach = joint(this.root, shoulder);
  private readonly wave = joint(this.reach, elbow, shoulder);
  private readonly palm = joint(this.wave, wrist, elbow);
  private readonly feet = new THREE.Mesh(
    new THREE.PlaneGeometry(0.7, 0.677).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: createBlobShadowTexture(),
      depthWrite: false,
      transparent: true,
    }),
  );
  private readonly reduce =
    typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  private current: WaitingPlace | undefined;
  private zone?: Readonly<CurbZoneVisual>;
  constructor(
    group: THREE.Group,
    private readonly places: WaitingPlace[],
  ) {
    const mesh = this.figure;
    mesh.name = 'Waiting passenger';
    mesh.bind(new THREE.Skeleton([this.root, this.face, this.reach, this.wave, this.palm]));
    mesh.receiveShadow = mesh.castShadow = true;
    mesh.visible = false;
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.88, 0), 1.15);
    this.feet.position.y = 0.006;
    mesh.add(this.feet);
    group.add(mesh);
  }
  update(zone: Readonly<CurbZoneVisual>, x: number, z: number, t: number, night: number) {
    const mesh = this.figure;
    if (this.zone !== zone) {
      this.zone = zone;
      this.current = undefined;
      if (zone.purpose === 'pickup' && zone.active) {
        for (let i = 0; i < this.places.length; i++) {
          const p = this.places[i]!;
          if (p.anchor.pos.x === zone.x && p.anchor.pos.z === zone.z) {
            this.current = p;
            mesh.position.set(p.x, sidewalk.height, p.z);
            const color = mesh.geometry.getAttribute('color');
            color.array.set(this.clothes[p.style]!);
            color.needsUpdate = true;
            break;
          }
        }
      }
    }
    const place = this.current;
    mesh.visible = false;
    if (!place || !zone.active || zone.purpose !== 'pickup') return;
    const dx = x - place.x,
      dz = z - place.z;
    const squared = dx * dx + dz * dz;
    if (squared >= 128 * 128 || squared <= 2.81 * 2.81) return;
    const distance = Math.sqrt(squared);
    const boarding = zone.boarding ?? 0;
    const fade = Math.min(
      1 - THREE.MathUtils.smoothstep(boarding, 0.34, 1),
      (distance - 2.81) * 2.8,
      (128 - distance) * 0.046,
    );
    if (fade <= 0) return;
    mesh.visible = true;
    mesh.material.opacity = fade;
    mesh.material.emissive.setRGB(0.02 * night, 0.011 * night, 0.004 * night);
    this.feet.material.opacity = 0.46 * fade;
    const { anchor } = place;
    const angle = THREE.MathUtils.clamp(
      Math.atan2(dx * anchor.rightX + dz * anchor.rightZ, -dx * anchor.dirX - dz * anchor.dirZ),
      -1.69,
      -0.12,
    );
    const body = -0.49 + 0.45 * angle;
    mesh.rotation.y = zone.yawRad + body;
    const near =
      THREE.MathUtils.smoothstep(distance, 3.8, 9) *
      (1 - THREE.MathUtils.smoothstep(distance, 27, 43));
    if (this.reduce?.matches) t = 0;
    const phase = t * 5.2 + place.style;
    this.face.rotation.set(0.046 + 0.029 * Math.sin(t * 1.86), angle - body, -0.03);
    this.reach.rotation.z = -0.43 - near * 0.38 + boarding * 1.04;
    this.wave.rotation.z = 0.414 + boarding * 0.97 + near * (0.18 + 0.23 * Math.sin(phase));
    this.palm.rotation.z = 0.12 + near * 0.155 * Math.sin(phase - 0.65);
  }
  dispose() {
    this.figure.skeleton.dispose();
    this.figure.geometry.dispose();
    this.figure.material.dispose();
    this.feet.geometry.dispose();
    this.feet.material.map?.dispose();
    this.feet.material.dispose();
  }
}
