import * as THREE from 'three';
import type { BuildingBlockDef } from '../shared/road-graph';
import { MeshBatch, type Disposable, type Point } from './mesh-batch';
import { NearbyInstances, type Placement } from './nearby-instances';
import { createSignTexture } from './textures';

// One local atlas. Original shop names are decoration, never route data.
const signs = [
  ['MORNING STAR', '#1e5154'],
  ['FRESH  •  DELI', '#ae432e'],
  ['CHAPTERS', '#4c3544'],
  ['CUT   +   COLOR', '#294572'],
  ['CITY  COFFEE', '#604035'],
  ['MERCANTILE', '#1f5c4e'],
  ['VINYL  ROOM', '#262f3a'],
  ['LUNCHETTE', '#cb633d'],
  ['CORNER  STORE', '#2b4e61'],
  ['BAKEHOUSE', '#995742'],
  ['PETAL  &  STEM', '#456649'],
  ['FINE   PRINT', '#264861'],
  ['NIGHT  SHIFT', '#93424f'],
  ['ORCHARD', '#35523d'],
  ['NOODLES', '#983024'],
  ['POST   &   INK', '#1d313f'],
] as const;

class SignBatch {
  private readonly points: number[] = [];
  private readonly uvs: number[] = [];
  private readonly indices: number[] = [];
  add(center: Point, yaw: number, width: number, id: number) {
    const i = this.points.length / 3;
    const x = Math.cos(yaw) * width * 0.5,
      z = -Math.sin(yaw) * width * 0.5;
    for (const [u, v] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const) {
      this.points.push(center[0] + x * u, center[1] + v * 0.381, center[2] + z * u);
      this.uvs.push(0.5 + u * 0.494, 1 - (id + 0.5 - v * 0.466) / signs.length);
    }
    // Close the top and ends all the way to the wall at distant LOD.
    for (const u of [-1, 1]) {
      this.points.push(
        center[0] + x * u - Math.sin(yaw) * 1.4,
        center[1] + 0.783,
        center[2] + z * u - Math.cos(yaw) * 1.4,
      );
      this.uvs.push(0.5 + u * 0.494, 1 - (id + 0.066) / signs.length);
    }
    this.indices.push(
      i,
      i + 1,
      i + 2,
      i,
      i + 2,
      i + 3,
      i + 3,
      i + 2,
      i + 5,
      i + 3,
      i + 5,
      i + 4,
      i,
      i + 3,
      i + 4,
      i + 1,
      i + 5,
      i + 2,
    );
  }
  build(group: THREE.Group, disposables: Disposable[]) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.points, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geo.setIndex(this.indices);
    const map = createSignTexture(signs);
    const mat = new THREE.MeshBasicMaterial({ map });
    group.add(new THREE.Mesh(geo, mat));
    disposables.push(geo, map, mat);
  }
}

function shopRow(
  b: BuildingBlockDef,
  side: number,
  seed: number,
  trim: Placement[],
  labels: SignBatch,
) {
  const yaw = (b.yawRad ?? 0) + (side * Math.PI) / 2;
  const w = side % 2 === 0 ? b.halfWidthX : b.halfLengthZ;
  const d = side % 2 === 0 ? b.halfLengthZ : b.halfWidthX;
  const cx = Math.cos(yaw),
    sz = Math.sin(yaw);
  const bays = Math.max(1, Math.floor((w * 2) / 9.65));
  const width = (w * 2) / bays;
  const at = (offset: number, y: number, depth: number): Point => [
    b.centerX + cx * offset + sz * (d + depth),
    y,
    b.centerZ - sz * offset + cx * (d + depth),
  ];
  const cornice = b.heightM < 25 ? 0xe1cab0 : 0xb3b5ae;
  trim.push({ center: at(0, 4.43, 0.125), size: [2 * w + 0.7, 0.33, 0.53], color: cornice, yaw });
  trim.push({
    center: at(0, 4.219, 0.08),
    size: [2 * w + 0.401, 0.101, 0.421],
    color: 0x494447,
    yaw,
  });
  for (let i = 0; i < bays; i++) {
    const n = seed * 23 + side * 5 + i * 31;
    const sign = n % signs.length;
    const offset = (i + 0.5) * width - w;
    trim.push({
      center: at(offset - width * 0.5 + 0.24, 2.19, 0.091),
      size: [0.492, 4.332, 0.344],
      color: cornice,
      yaw,
    });
    if (n % 5 === 0 || n % 7 === 0) {
      trim.push({
        center: at(offset, 3.318, 0.731),
        size: [width * 0.79, 0.23, 1.733],
        color: 0x425466,
        yaw,
      });
      continue;
    }
    const canopyColor = Number.parseInt(signs[sign]![1].slice(1), 16);
    const span = width * (n % 2 === 0 ? 0.86 : 0.72);
    trim.push({
      center: at(offset, 3.479, 0.635),
      size: [span, 0.29, 1.422],
      color: canopyColor,
      yaw,
    });
    trim.push({
      center: at(offset, 3.085, 1.31),
      size: [span, 0.075, 0.114],
      color: 0xf9ead1,
      yaw,
    });
    labels.add(at(offset, 3.489, 1.36), yaw, span, sign);
    trim.push({
      center: at(offset, 1.637, 0.031),
      size: [1.766, 2.92, 0.119],
      color: 0x273742,
      yaw,
    });
    trim.push({
      center: at(offset, 0.223, 0.411),
      size: [2.24, 0.155, 1.074],
      color: cornice,
      yaw,
    });
  }
}

export function buildShopfronts(
  blocks: readonly BuildingBlockDef[],
  group: THREE.Group,
  disposables: Disposable[],
) {
  const roofs = new MeshBatch();
  const trim: Placement[] = [],
    labels = new SignBatch();
  for (const [i, b] of blocks.entries()) {
    for (let side = 0; side < 4; side++) shopRow(b, side, i, trim, labels);
    // Rooftops remain visible far beyond the sidewalk detail radius.
    if (b.heightM > 36) {
      const h = b.heightM * 0.118;
      const box = (scale: number, height: number, y: number, tint: number) =>
        roofs.add(
          new THREE.BoxGeometry(b.halfWidthX * scale, height, b.halfLengthZ * scale)
            .rotateY(b.yawRad ?? 0)
            .translate(b.centerX, b.heightM + y, b.centerZ),
          tint,
        );
      box(1.486, h, h / 2, b.colorHex);
      box(1.494, 0.47, h, b.trimColorHex);
      if (i % 3 === 0)
        roofs.box(0x647487, [0.565, h * 1.48, 0.565], [b.centerX, b.heightM + h * 1.73, b.centerZ]);
    }
  }
  const roof = new THREE.Mesh(
    roofs.build(),
    new THREE.MeshStandardMaterial({ vertexColors: true }),
  );
  group.add(roof);
  disposables.push(roof.geometry, roof.material);
  labels.build(group, disposables);
  const fronts = new NearbyInstances(
    trim,
    new THREE.BoxGeometry(),
    new THREE.MeshStandardMaterial({ roughness: 0.78 }),
    3,
  );
  fronts.mesh.receiveShadow = true;
  group.add(fronts.mesh);
  disposables.push(fronts);
  return fronts;
}
