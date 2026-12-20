import * as THREE from 'three';
import { shopBays, type BlockDesign } from './block-design';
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
  add(center: Point, yaw: number, width: number, id: number, awning: boolean) {
    const i = this.points.length / 3;
    const x = Math.cos(yaw) * width * 0.5,
      z = -Math.sin(yaw) * width * 0.5;
    for (const [u, v] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const) {
      this.points.push(
        center[0] + x * u,
        center[1] + v * (awning ? 0.4 : 0.292),
        center[2] + z * u,
      );
      this.uvs.push(0.5 + u * 0.494, 1 - (id + 0.5 - v * 0.466) / signs.length);
    }
    if (!awning) {
      this.indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
      return;
    }
    const reach = 1.61;
    // Close the top and ends all the way to the wall at distant LOD.
    for (const u of [-1, 1]) {
      this.points.push(
        center[0] + x * u - Math.sin(yaw) * reach,
        center[1] + 0.944,
        center[2] + z * u - Math.cos(yaw) * reach,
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

function shopRow(b: BlockDesign, side: number, trim: Placement[], labels: SignBatch) {
  const yaw = (b.yawRad ?? 0) + (side * Math.PI) / 2;
  const w = side % 2 === 0 ? b.halfWidthX : b.halfLengthZ;
  const d = side % 2 === 0 ? b.halfLengthZ : b.halfWidthX;
  const cx = Math.cos(yaw),
    sz = Math.sin(yaw);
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
  function piece(offset: number, height: number, depth: number, size: Point, color: number) {
    trim.push({ center: at(offset, height, depth), size, color, yaw });
  }
  for (const { sign, width, offset, door, awning } of shopBays(b, side, signs.length)) {
    const edge = offset - width * 0.5;
    const post = b.district === 'old_city' ? 0.32 : awning ? 0.45 : 0.58;
    piece(edge + post / 2, 2.19, 0.091, [post, 4.332, 0.344], cornice);
    const shopColor = Number.parseInt(signs[sign]![1].slice(1), 16);
    const span = Math.min(width - post - 0.32, awning ? 8.34 : 5.92);
    const y = awning ? 3.24 : 3.67;
    const center = offset + post / 2;
    if (awning) {
      piece(center, y, 0.721, [span, 0.29, 1.59], shopColor);
      piece(center, y - 0.412, 1.536, [span, 0.091, 0.133], 0xf9ead1);
    } else {
      piece(center, y, 0.07, [width - post, 1.04, 0.195], sign % 2 === 0 ? 0x283840 : 0x564a44);
      piece(center, y - 0.52, 0.16, [width - post, 0.11, 0.36], cornice);
    }
    labels.add(at(center, y, awning ? 1.556 : 0.19), yaw, span, sign, awning);
    const entry = offset + door;
    const doorWidth = width < 9 ? 1.34 : 1.76;
    piece(entry, 1.635, 0.041, [doorWidth, 2.92, 0.135], 0x222c36);
    // Glazed doors with a short kick plate and contrasting pull rail.
    piece(entry, 1.81, 0.12, [doorWidth - 0.23, 2.28, 0.041], sign % 3 ? 0x46565e : 0x534a3b);
    piece(entry + doorWidth * 0.27, 1.31, 0.168, [0.061, 0.83, 0.076], 0xcab592);
    piece(entry, 0.223, 0.411, [doorWidth + 0.35, 0.155, 1.074], cornice);
    piece(center, 0.285, 0.04, [width - post, 0.36, 0.084], shopColor);
  }
}

export function buildShopfronts(
  blocks: readonly BlockDesign[],
  group: THREE.Group,
  disposables: Disposable[],
) {
  const roofs = new MeshBatch();
  const trim: Placement[] = [],
    labels = new SignBatch();
  for (const [i, b] of blocks.entries()) {
    for (let side = 0; side < 4; side++) shopRow(b, side, trim, labels);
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
  const moulding = new THREE.BoxGeometry();
  // Every box faces local +Z, with its back against the wall or another piece.
  moulding.setDrawRange(0, 30);
  const fronts = new NearbyInstances(
    trim,
    moulding,
    new THREE.MeshStandardMaterial({ roughness: 0.78 }),
    3,
  );
  fronts.mesh.receiveShadow = true;
  group.add(fronts.mesh);
  disposables.push(fronts);
  return fronts;
}
