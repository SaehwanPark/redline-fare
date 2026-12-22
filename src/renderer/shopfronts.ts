import { type StreetRange, streetRanges } from './street-range';
import { upperStoreys, roofline } from './urban-masonry';
import * as THREE from 'three';
import { shopBays, type BlockDesign } from './block-design';
import { MeshBatch, type Disposable, type Point } from './mesh-batch';
import { NearbyInstances, type Placement } from './nearby-instances';
import { Awnings, frontage } from './shop-awning';
import { DisplayWindows, type Night } from './shop-glass';
import { stores } from './retail-atlas';

export function shopRow(
  b: BlockDesign,
  side: number,
  trim: Placement[],
  labels: Awnings,
  glass: DisplayWindows,
) {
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
  upperStoreys(b, 2 * w, yaw, at, trim);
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
  for (const shop of shopBays(b, side, stores.length)) {
    glass.add(at, shop);
    labels.add(at, shop);
    const { offset, profile, sign } = shop;
    const { depth, top, bottom, width } = frontage(shop);
    const metal = sign % 2 ? 0x373734 : 0x203342;
    piece(offset, bottom, depth, [width + 0.066, 0.061, 0.083], sign % 3 ? 0xe1c593 : 0xced7d4);
    if (profile === 'marquee' || profile === 'framed') {
      piece(offset, top + 0.041, depth * 0.5, [width + 0.136, 0.121, depth + 0.194], metal);
      piece(offset, bottom - 0.057, depth * 0.5, [width + 0.115, 0.096, depth + 0.12], metal);
    }
    if (profile === 'arcade' || profile === 'transom') {
      for (const side of [-1, 1]) {
        const x = offset + side * (width / 2 + 0.138);
        piece(
          x,
          (bottom + top) / 2,
          depth * 0.5,
          [0.151, top - bottom + 0.162, depth + 0.097],
          cornice,
        );
      }
    }
  }
}

export function buildShopfronts(
  blocks: readonly BlockDesign[],
  group: THREE.Group,
  disposables: Disposable[],
  night: Night,
  range: StreetRange,
) {
  const roofs = new MeshBatch();
  const trim: Placement[] = [],
    labels = new Awnings(),
    glass = new DisplayWindows();
  for (const b of blocks) {
    for (let side = 0; side < 4; side++) shopRow(b, side, trim, labels, glass);
    roofline(b, roofs);
  }
  const roof = new THREE.Mesh(
    roofs.build(),
    new THREE.MeshStandardMaterial({ vertexColors: true }),
  );
  group.add(roof);
  disposables.push(roof.geometry, roof.material);
  glass.build(group, disposables, night);
  labels.build(group, disposables, night);
  const moulding = new THREE.BoxGeometry();
  // Every box faces local +Z, with its back against the wall or another piece.
  moulding.setDrawRange(0, 30);
  const fronts = new NearbyInstances(
    trim,
    moulding,
    range.surface(streetRanges.trim, { roughness: 0.78 }),
    streetRanges.trim,
  );
  // On the river approach every storefront in the cell can lie behind
  // the camera. Allocate both spheres here, before the first ride.
  fronts.mesh.computeBoundingSphere();
  fronts.mesh.frustumCulled = true;
  fronts.mesh.receiveShadow = true;
  group.add(fronts.mesh);
  disposables.push(fronts);
  return fronts;
}
