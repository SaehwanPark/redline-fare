import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export type Point = readonly [number, number, number];
export type Disposable = { dispose(): void };

/** One vertex-coloured buffer per material. Only used at scene or preset creation. */
export class MeshBatch {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];
  private readonly normals: number[] = [];
  private readonly color = new THREE.Color();
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly c = new THREE.Vector3();

  add(geometry: THREE.BufferGeometry, tint: number) {
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const index = geometry.getIndex();
    this.color.setHex(tint);
    const vertices = index?.count ?? position.count;
    for (let i = 0; i < vertices; i++) {
      const v = index ? index.getX(i) : i;
      this.positions.push(position.getX(v), position.getY(v), position.getZ(v));
      this.normals.push(normal.getX(v), normal.getY(v), normal.getZ(v));
      this.colors.push(this.color.r, this.color.g, this.color.b);
    }
    geometry.dispose();
  }

  box(tint: number, size: Point, center: Point, radius = 0) {
    const box =
      radius > 0 ? new RoundedBoxGeometry(...size, 1, radius) : new THREE.BoxGeometry(...size);
    this.add(box.translate(...center), tint);
  }

  quad(tint: number, a: Point, b: Point, c: Point, d: Point) {
    this.a.set(...a);
    this.b.set(...b).sub(this.a);
    this.c.set(...c).sub(this.a);
    const normal = this.b.cross(this.c).normalize();
    this.color.setHex(tint);
    this.positions.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let i = 0; i < 6; i++) {
      this.colors.push(this.color.r, this.color.g, this.color.b);
      this.normals.push(normal.x, normal.y, normal.z);
    }
  }

  get vertexCount() {
    return this.positions.length / 3;
  }

  build(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    return geo;
  }
}
