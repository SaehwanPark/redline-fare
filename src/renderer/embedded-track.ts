import { streetDepth } from './street-depth';
import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  attribute,
  mix,
  positionWorld,
  smoothstep,
  texture,
  transformNormalToView,
  uv,
  vec3,
} from 'three/tsl';
import type { RoadEdge } from '../shared/road-graph';
import type { Disposable } from './mesh-batch';

// Inner running faces of the two rails. See SEPTA's Route 11 memo in
// the street test record. The positions come from the compressed lanes.
export const gauge = 1.588;
const crown = 0.068;
const groove = 0.038;
const bands = [
  [-0.119, -0.075, 0x575451, 0],
  [-0.075, -groove, 0x443733, 0.4],
  [-groove, 0, 0x14181e, 0],
  [0, 0.009, 0x786c63, 0.71],
  [0.009, 0.046, 0xf5f2e8, 1],
  [0.046, crown, 0xa9afb4, 0.94],
  [crown, 0.094, 0x664b39, 0.45],
  [0.094, 0.137, 0x3f3936, 0],
] as const;

export function tracks(e: RoadEdge) {
  const centers = e.lanes.map((l) => l.lateralOffsetM);
  if (!e.oneWay) centers.push(...centers.map((x) => -x));
  return centers.flatMap((x) =>
    [-1, 1].map((s) => {
      const face = x + (s * gauge) / 2;
      const center = face + s * 0.009;
      return {
        edge: e,
        face,
        side: s,
        cut: {
          ...e,
          startX: e.startX + center * e.rightX,
          startZ: e.startZ + center * e.rightZ,
          endX: e.endX + center * e.rightX,
          endZ: e.endZ + center * e.rightZ,
          roadHalfWidthM: 0.128,
        },
      };
    }),
  );
}

export function railGeometry(rails: RoadEdge[]) {
  const pos: number[] = [],
    colors: number[] = [],
    tex: number[] = [],
    metal: number[] = [],
    margins: number[] = [],
    idx: number[] = [];
  const color = new THREE.Color();
  for (const e of rails) {
    const min = -e.setbackM,
      max = e.lengthM + e.setbackM;
    const add = (l: number, r: number, tint: number, m: number) => {
      const start = metal.length;
      color.setHex(tint);
      for (const d of [min, max]) {
        for (const w of [l, r]) {
          const x = e.startX + e.dirX * d + e.rightX * w,
            z = e.startZ + e.dirZ * d + e.rightZ * w;
          pos.push(x, 0, z);
          // Joint spacing is in metres and follows the street across
          // the original pad boundaries, including reversed segments.
          tex.push(w, (x * e.dirX + z * e.dirZ) / 5.25);
          // Distances to the two rail beds across this slab. The curb
          // is a continuous pour, with no wear from a fictitious rail.
          margins.push(l === -e.roadHalfWidthM ? 8 : w - l, r === e.roadHalfWidthM ? 8 : r - w);
          colors.push(color.r, color.g, color.b);
          metal.push(m);
        }
      }
      idx.push(start, start + 1, start + 2, start + 1, start + 3, start + 2);
    };
    const strips = tracks(e)
      .flatMap(({ face, side }) =>
        bands.map(([lo, hi, tint, m]) => {
          const a = face + side * lo,
            b = face + side * hi;
          return { left: Math.min(a, b), right: Math.max(a, b), tint, m };
        }),
      )
      .sort((a, b) => a.left - b.left);
    let last = -e.roadHalfWidthM;
    for (const { left, right, tint, m } of strips) {
      if (left - last > 0.00001) add(last, left, 0x787573, -1);
      add(left, right, tint, m);
      last = right;
    }
    if (last < e.roadHalfWidthM) add(last, e.roadHalfWidthM, 0x787573, -1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setAttribute('steel', new THREE.Float32BufferAttribute(metal, 1));
  g.setAttribute('margins', new THREE.Float32BufferAttribute(margins, 2));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(tex, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function buildTracks(
  roads: RoadEdge[],
  group: THREE.Group,
  resources: Disposable[],
  noise: THREE.DataTexture | null,
) {
  if (!roads.length) return;
  const geometry = railGeometry(roads);
  const material = noise
    ? trackFinish(noise)
    : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 });
  streetDepth(material, 'rails');
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  group.add(mesh);
  resources.push(geometry, material);
}
function trackFinish(noise: THREE.DataTexture) {
  const mat = new MeshStandardNodeMaterial();
  const steel = attribute('steel', 'float');
  const slab = steel.lessThan(0);
  const polish = steel.max(0);
  const detail = texture(noise, positionWorld.xz.mul(0.35));
  const rain = texture(noise, positionWorld.xz.mul(0.064));
  const margins = attribute('margins', 'vec2');
  const grit = detail.r.sub(0.5);
  const rough = detail.g.sub(0.5);
  const weather = rain.a.sub(0.5);
  // A saw cut across the pour, a pair of longitudinal joints and the
  // tar packed along the bed of each rail have distinct wear patterns.
  const seam = uv().y.add(0.5).fract().sub(0.5).abs().mul(5.25);
  const center = uv().x.abs().sub(0.375).abs();
  const gap = seam.min(center).add(rough.mul(0.014));
  const seal = smoothstep(0.007, 0.031, gap);
  const lip = smoothstep(0.018, 0.069, gap).oneMinus().mul(seal);
  const edge = margins.x.min(margins.y).add(rough.mul(0.05));
  const resin = smoothstep(0.017, 0.064, edge);
  const zone = smoothstep(0.024, 0.518, edge.add(weather.mul(0.32))).oneMinus();
  const track = zone.mul(rain.b.mul(0.53).add(0.42)).mul(detail.b.mul(0.57).add(0.68));
  const patina = vec3(0.39, 0.5, 0.56).mul(track).oneMinus();
  const fleck = rain.g.mul(0.46).add(rough.mul(0.55)).add(grit.mul(0.54));
  const patch = weather.mul(0.38).add(fleck.mul(0.43)).add(0.695);
  const concrete = patina
    .mul(patch)
    .mul(seal.mul(0.64).add(0.36).add(lip.mul(0.21)))
    .mul(resin.mul(0.7).add(0.3));
  const base = attribute('color', 'vec3');
  const metal = base.mul(grit.mul(0.38).add(weather.mul(0.22)).add(0.971));
  mat.colorNode = slab.select(base.mul(concrete), metal);
  mat.normalNode = transformNormalToView(
    vec3(grit.mul(0.21), 1, rough.mul(0.18))
      .mul(vec3(polish.oneMinus(), 1, polish.oneMinus()))
      .normalize(),
  );
  mat.metalnessNode = polish.mul(0.78);
  mat.roughnessNode = slab.select(
    rough.mul(0.25).add(0.812).sub(track.mul(0.32)).clamp(0.416, 0.954),
    mix(rain.g.mul(0.255).add(0.512), 0.249, polish),
  );
  mat.emissiveNode = vec3(0.031, 0.035, 0.045).mul(polish);
  return mat;
}
