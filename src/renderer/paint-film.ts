import * as THREE from 'three';
import { MeshStandardNodeMaterial, MeshBasicNodeMaterial } from 'three/webgpu';
import { attribute, positionWorld, smoothstep, texture, uv } from 'three/tsl';
import { subtractRoad, type Point } from '../shared/road-cut';
import type { RoadEdge } from '../shared/road-graph';
import type { LaneMarkerDef } from '../shared/world-layout';
import type { Placement } from '../shared/street-border';
import type { Disposable } from './mesh-batch';
import { streetDepth } from './street-depth';
import { tracks } from './embedded-track';

export function laneStamps(markers: readonly LaneMarkerDef[]): Placement[] {
  return markers.map((m) => ({
    center: [m.x, 0, m.z],
    size: [2 * m.halfWidthX, 1, 2 * m.halfLengthZ],
    yaw: m.yawRad,
    color: m.colorHex,
  }));
}

// Clip the stamped film to the edge of the grooved steel. Segmenting a
// stripe changes neither its local UV nor the asphalt grain beneath it.
export function paintGeometry(stamps: readonly Placement[], rails: RoadEdge[]) {
  const cuts = rails.flatMap(tracks).map(({ cut: e }) => {
    const r = e.roadHalfWidthM + e.setbackM;
    return {
      e,
      x: 0.5 * (e.startX + e.endX),
      z: 0.5 * (e.startZ + e.endZ),
      w: (Math.abs(e.dirX) * e.lengthM) / 2 + r,
      d: (Math.abs(e.dirZ) * e.lengthM) / 2 + r,
    };
  });
  const pos: number[] = [],
    uvs: number[] = [],
    colors: number[] = [],
    idx: number[] = [];
  const tint = new THREE.Color();
  for (const p of stamps) {
    const [x, , z] = p.center,
      [width, , length] = p.size;
    const c = Math.cos(p.yaw),
      s = Math.sin(p.yaw);
    const pt = (u: number, v: number): Point => ({
      x: x + u * width * c + v * length * s,
      z: z - u * width * s + v * length * c,
    });
    const boundX = (Math.abs(width * c) + Math.abs(length * s)) * 0.5;
    const boundZ = (Math.abs(width * s) + Math.abs(length * c)) * 0.5;
    let pieces = [[pt(-0.5, -0.5), pt(-0.5, 0.5), pt(0.5, 0.5), pt(0.5, -0.5)]];
    for (const cut of cuts) {
      if (Math.abs(x - cut.x) > cut.w + boundX || Math.abs(z - cut.z) > cut.d + boundZ) continue;
      pieces = subtractRoad(pieces, cut.e);
    }
    tint.setHex(p.color);
    for (const cell of pieces) {
      const start = pos.length / 3;
      for (const q of cell) {
        const dx = q.x - x,
          dz = q.z - z;
        pos.push(q.x, 0, q.z);
        uvs.push(0.5 + (c * dx - s * dz) / width, 0.5 + (s * dx + c * dz) / length);
        colors.push(tint.r, tint.g, tint.b);
      }
      for (let i = 2; i < cell.length; i++) idx.push(start, start + i - 1, start + i);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}
function paintFilm(noise: THREE.DataTexture, reflective: boolean) {
  const mat = reflective
    ? new MeshBasicNodeMaterial()
    : new MeshStandardNodeMaterial({ roughness: 0.814 });
  const color = attribute('color', 'vec3');
  const grain = texture(noise, positionWorld.xz.mul(0.213));
  const wear = texture(noise, positionWorld.zx.mul(0.055));
  const edge = uv().x.sub(0.5).abs();
  const fray = smoothstep(0.399, 0.5, edge.add(grain.g.sub(0.5).mul(0.075)));
  const abrasion = grain.r.add(grain.g.mul(0.31)).add(wear.a.mul(0.36)).sub(fray.mul(0.229));
  const coat = smoothstep(0.4, 0.753, abrasion);
  // Keep the luminance of the navigation aids. The worn paint is
  // opaque, with dark embedded flecks rather than cutout alpha.
  const film = reflective ? coat.mul(0.342).add(0.675) : coat.mul(0.528).add(0.452);
  mat.colorNode = color.mul(film).mul(grain.b.mul(0.112).add(0.94));
  return mat;
}

export function addPaint(
  stamps: readonly Placement[],
  rails: RoadEdge[],
  group: THREE.Group,
  resources: Disposable[],
  noise: THREE.DataTexture | null,
  reflective: boolean,
) {
  const geometry = paintGeometry(stamps, rails);
  const material = noise
    ? paintFilm(noise, reflective)
    : reflective
      ? new THREE.MeshBasicMaterial({ vertexColors: true })
      : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.81 });
  streetDepth(material, reflective ? 'lane' : 'markings');
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = !reflective;
  group.add(mesh);
  resources.push(geometry, material);
}
