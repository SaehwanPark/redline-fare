import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { texture } from 'three/tsl';
import type { Profile, Shop } from './block-design';
import type { Disposable } from './mesh-batch';
import type { Front, Night } from './shop-glass';
import { retailSigns, stores } from './retail-atlas';
import { createCanvas } from './textures';

// Outer edge, underside, then the profile from the nose to the wall.
// The shop fascia is always set above street and vehicle headroom.
const section: Record<Profile, readonly (readonly [number, number])[]> = {
  canvas: [
    [1.39, 2.78],
    [1.39, 3.37],
    [0, 4.13],
  ],
  barrel: [
    [1.18, 2.81],
    [1.18, 3.34],
    [1.09, 3.67],
    [0.82, 3.95],
    [0.49, 4.075],
    [0, 4.09],
  ],
  marquee: [
    [1.7, 3.04],
    [1.7, 3.81],
    [0, 3.81],
  ],
  transom: [
    [0.16, 3.32],
    [0.16, 4.12],
    [0, 4.12],
  ],
  arcade: [
    [0.34, 3.11],
    [0.34, 3.76],
    [0.27, 3.89],
    [0, 3.89],
  ],
  framed: [
    [0.24, 3.13],
    [0.24, 4.035],
    [0, 4.035],
  ],
};

export function frontage(s: Shop) {
  const path = section[s.profile];
  const [depth, bottom] = path[0]!;
  const top = path[1]![1];
  const width = Math.min(s.width - (s.awning ? 0.49 : 0.75), s.awning ? 10.4 : 7.85);
  const signWidth = Math.min(width - 0.08, (top - bottom) * 9.45);
  return { depth, bottom, top, width, signWidth, path };
}

function cloth() {
  const { canvas, ctx } = createCanvas(128);
  const fold = ctx.createLinearGradient(0, 0, 128, 0);
  fold.addColorStop(0, '#c1b8ac');
  fold.addColorStop(0.03, '#eee9df');
  fold.addColorStop(0.4, '#ffffff');
  fold.addColorStop(1, '#ccc4b9');
  ctx.fillStyle = fold;
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#615049';
  ctx.fillRect(0, 0, 3, 128);
  ctx.fillStyle = '#eee4cc';
  ctx.fillRect(7, 0, 6, 128);
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

export class Awnings {
  private readonly signs: number[] = [];
  private readonly labels: number[] = [];
  private readonly faces: number[] = [];
  private readonly points: number[] = [];
  private readonly uvs: number[] = [];
  private readonly colors: number[] = [];
  private readonly indices: number[] = [];
  add(at: Front, s: Shop) {
    const { depth, bottom, top, width, signWidth, path } = frontage(s);
    const { sign, offset, profile } = s;
    const tint = new THREE.Color(stores[sign]![1]);
    const cloth = profile === 'barrel' || profile === 'canvas';
    const base = this.signs.length / 3;
    for (const [u, v] of [
      [-1, 0],
      [1, 0],
      [1, 1],
      [-1, 1],
    ] as const) {
      this.signs.push(
        ...at(offset + (u * signWidth) / 2, v ? top - 0.014 : bottom + 0.027, depth + 0.027),
      );
      this.labels.push(0.5 + u * 0.495, 1 - (sign + 0.96 - v * 0.92) / stores.length);
    }
    this.faces.push(base, base + 1, base + 2, base, base + 2, base + 3);

    // An indexed strip with closed side panels. The back wall already
    // covers the edge at depth 0. The side triangles reuse the strip.
    let k = this.points.length / 3;
    for (const [i, [z, y]] of ([[0, bottom], ...path] as const).entries()) {
      const fabric = cloth && i > 2;
      for (const u of [-1, 1]) {
        this.points.push(...at(offset + (u * width) / 2, y, z));
        this.uvs.push(cloth ? (u + 1) * Math.round(width * 1.03) + 0.43 : 0.43, z);
        const gain = i === 0 ? 0.25 : fabric ? 1.36 : 0.82;
        this.colors.push(tint.r * gain, tint.g * gain, tint.b * gain);
      }
      if (i) {
        this.indices.push(k - 2, k - 1, k, k, k - 1, k + 1);
        if (i >= 2) this.indices.push(k - i * 2, k - 2, k, k - i * 2 + 1, k + 1, k - 1);
      }
      k += 2;
    }
  }
  build(group: THREE.Group, resources: Disposable[], night: Night) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.signs, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.labels, 2));
    geo.setIndex(this.faces);
    geo.computeVertexNormals();
    const map = retailSigns();
    const mat = night ? new MeshStandardNodeMaterial() : new THREE.MeshBasicMaterial({ map });
    if (night && mat instanceof MeshStandardNodeMaterial) {
      const panel = texture(map).rgb;
      mat.colorNode = panel;
      mat.emissiveNode = panel.mul(night.mul(0.46).add(0.26));
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'storefront signs';
    const fabric = new THREE.BufferGeometry();
    fabric.setAttribute('position', new THREE.Float32BufferAttribute(this.points, 3));
    fabric.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    fabric.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    fabric.setIndex(this.indices);
    fabric.computeVertexNormals();
    const linen = cloth();
    const covers = new THREE.MeshStandardMaterial({
      map: linen,
      vertexColors: true,
      roughness: 0.89,
    });
    const canopy = new THREE.Mesh(fabric, covers);
    canopy.receiveShadow = true;
    group.add(mesh, canopy);
    resources.push(geo, map, mat, fabric, linen, covers);
  }
}
