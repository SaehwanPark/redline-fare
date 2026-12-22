import { oppositeWalls, reflectedWalls } from './opposite-wall';
import { masonryStride } from './urban-masonry';
import * as THREE from 'three';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import {
  attribute,
  cameraPosition,
  dot,
  float,
  floor,
  fract,
  fwidth,
  hash,
  max,
  min,
  mix,
  normalWorldGeometry,
  positionWorld,
  smoothstep,
  step,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import { shopHeight, windowCount, type BlockDesign } from './block-design';

/** The four wall quads each have an integer number of bays and storeys.
 * UVs are local to a facade, so the last room never wraps around a corner. */
function wallGeometry(blocks: readonly BlockDesign[], retail: boolean) {
  const pos: number[] = [],
    uvs: number[] = [],
    tints: number[] = [],
    indices: number[] = [],
    styles: number[] = [],
    masonry: number[] = [];
  const reflected: number[] = [];
  const tint = new THREE.Color();
  for (const [i, b] of blocks.entries()) {
    const w = b.halfWidthX,
      l = b.halfLengthZ;
    const cos = Math.cos(b.yawRad ?? 0),
      sin = Math.sin(b.yawRad ?? 0);
    // Retain the brick / stone family and variation from the city pack.
    tint.setHex(b.colorHex);
    const { brick, curtain } = b;
    tint.lerp(
      new THREE.Color(brick ? 0xc98862 : curtain ? 0x435d78 : 0xbfb6a1),
      brick ? 0.14 : curtain ? 0.35 : 0.38 + (i % 4) * 0.067,
    );
    const historic = b.district === 'old_city' && b.heightM < 43;
    const lightStone = b.district === 'parkway';
    if (historic) tint.lerp(new THREE.Color(0xa04a33), 0.47);
    if (lightStone) tint.lerp(new THREE.Color(0xc9bca5), 0.63);
    const bottom = retail ? shopHeight : 0;
    const floors = Math.max(2, Math.round((b.heightM - bottom) / (brick ? 3.39 : 3.89)));
    for (const [x, z, dx, dz] of [
      [-w, l, w * 2, 0],
      [w, l, 0, -l * 2],
      [w, -l, -w * 2, 0],
      [-w, -l, 0, l * 2],
    ] as const) {
      const n = pos.length / 3;
      const width = Math.hypot(dx, dz);
      const bays = windowCount(b, width);
      const spans = oppositeWalls(
        blocks,
        b,
        (dx * cos + dz * sin) / width,
        (dz * cos - dx * sin) / width,
        width / 2,
        dx === 0 ? w : l,
      );
      for (const [u, v] of [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ] as const) {
        const px = x + dx * u,
          pz = z + dz * u;
        pos.push(
          b.centerX + cos * px + sin * pz,
          bottom + (b.heightM - bottom) * v,
          b.centerZ + cos * pz - sin * px,
        );
        uvs.push(u * bays, v * floors + Number(retail));
        tints.push(tint.r, tint.g, tint.b);
        for (const span of spans) reflected.push(...span);
        masonry.push(
          masonryStride(b),
          Number(historic),
          Number(lightStone),
          Number(b.district === 'highway'),
        );
        styles.push(Number(brick || historic), Number(curtain), i * 391 + Math.abs(x + z), b.frame);
      }
      indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(tints, 3));
  geo.setAttribute('masonry', new THREE.Float32BufferAttribute(masonry, 4));
  geo.setAttribute('styleData', new THREE.Float32BufferAttribute(styles, 4));
  // WebGPU's default limit is eight bound vertex buffers. All three
  // reflection attributes share a single 48 byte row.
  const fronts = new THREE.InterleavedBuffer(
    new Float32Array(reflected),
    4 * reflectedWalls.length,
  );
  for (const [j, name] of reflectedWalls.entries())
    geo.setAttribute(name, new THREE.InterleavedBufferAttribute(fronts, 4, 4 * j));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Depth comes from ray intersections with the back, sides and ceiling of
// the room behind the window. The pane and its frame stay at the wall.
function facadeShader() {
  const material = new MeshStandardNodeMaterial();
  const night = uniform(0);
  const horizon = uniform(new THREE.Color(0xd1e6f4));
  const style = attribute('styleData', 'vec4');
  const type = attribute('masonry', 'vec4');
  const units = uv();
  const wall = attribute('color', 'vec3');
  const coord = fract(units);
  const outward = normalWorldGeometry;
  const eye = cameraPosition.sub(positionWorld);
  const distance = eye.length();
  const front = dot(eye, outward).abs().max(0.01);
  const slope = vec2(eye.x.mul(outward.z).sub(eye.z.mul(outward.x)), eye.y)
    .negate()
    .div(front);
  const ground = step(1, units.y).oneMinus();
  const windows = max(style.y, ground);
  // Group adjacent bays into narrow sashes, paired casements and wide transoms.
  const group = floor(units.x.div(float(2).add(style.w)));
  const pattern = fract(
    group
      .add(style.w)
      .mul(1 / 3)
      .add(0.12),
  );
  const narrow = step(0.3, pattern).oneMinus().mul(windows.oneMinus());
  const column = style.y.mul(ground.oneMinus()).mul(step(0.65, pattern));

  const wide = step(0.65, pattern).mul(windows.oneMinus());
  const width = mix(float(0.287).add(wide.mul(0.061)).sub(narrow.mul(0.039)), 0.459, windows);
  const height = mix(float(0.316).add(narrow.mul(0.044)), 0.394, windows);
  const point = coord.sub(vec2(0.5, 0.501)).div(vec2(width, height));
  const arch = point.x.pow2().mul(0.314).mul(type.y);
  const edge = max(point.x.abs(), max(point.y.add(arch), point.y.negate()));
  const aa = fwidth(units).length().mul(0.89).clamp(0.008, 0.34);
  const fade = smoothstep(265, 500, distance).oneMinus();
  const frame = smoothstep(float(1.136).sub(aa), float(1.136).add(aa), edge).oneMinus().mul(fade);
  const aperture = smoothstep(float(1).sub(aa), float(1).add(aa), edge).oneMinus().mul(fade);
  const vertical = point.x.abs().sub(wide.mul(0.43)).abs().mul(1.6).add(narrow).add(column);
  const horizontal = point.y.sub(float(0.318).sub(narrow.mul(0.29)).add(wide.mul(0.18))).abs();
  const mullion = mix(0.345, 1, smoothstep(0.021, aa.add(0.076), min(vertical, horizontal)));
  // Metal fins separate runs of continuous office glazing.
  const rib = smoothstep(
    0.013,
    aa.mul(0.2).add(0.043),
    fract(units.x.div(4).add(0.5)).sub(0.5).abs(),
  )
    .oneMinus()
    .mul(style.y)
    .mul(ground.oneMinus())
    .mul(fade);
  const colonial = min(
    fract(point.x.mul(1.45).add(0.5)).sub(0.5).abs(),
    fract(point.y.mul(2)).sub(0.5).abs(),
  );
  const sash = mix(
    1,
    smoothstep(0, 0.072, colonial).mul(0.73).add(0.27),
    type.y.mul(smoothstep(0.036, 0.11, aa).oneMinus()),
  );
  const pane = aperture.mul(mullion).mul(rib.oneMinus()).mul(sash);

  const ray = vec3(slope, 1);
  const nearFace = step(vec3(0), ray).mul(2).sub(1);
  const toPlane = nearFace.sub(vec3(point, 0)).div(nearFace.mul(ray.abs().max(0.0001)));
  const depth = min(toPlane.z, min(toPlane.x, toPlane.y)).max(0);
  const room = point.add(ray.xy.mul(depth));
  const back = smoothstep(0.971, 1, depth);
  const curtain = step(0.703, room.x.abs()).mul(back);
  const ceiling = smoothstep(0.898, 1, room.y);
  const litWall = room.y
    .add(1)
    .mul(0.181)
    .add(0.373)
    .add(ceiling.mul(0.31))
    .sub(curtain.mul(0.286));
  const seed = dot(floor(units), vec2(1, 73)).add(style.z.round());
  const variation = hash(seed);
  const lit = step(0.66, variation)
    .mul(0.785)
    .add(0.035)
    .add(ground.mul(step(0.265, variation)).mul(0.318));
  // Shades sit behind the mullions. Filter the fine slats out at distance,
  // retaining the silhouette of raised, half and lowered shades.
  const shadeSeed = hash(seed.add(95113));
  const bottom = shadeSeed.mul(3).sub(0.87);
  const slat = smoothstep(0.012, 0.044, aa)
    .oneMinus()
    .mul(smoothstep(0.38, 0.82, fract(point.y.mul(8))).mul(0.24));
  const shade = smoothstep(bottom.sub(aa), bottom.add(aa), point.y).mul(ground.oneMinus());
  const fabric = mix(vec3(0.37, 0.32, 0.235), vec3(0.24, 0.306, 0.33), step(0.64, variation))
    .mul(slat.oneMinus())
    .mul(variation.mul(0.31).add(0.6));
  const interior = vec3(0.043, 0.067, 0.103).mul(litWall).mul(variation.add(0.48));
  const glass = mix(interior, fabric, shade).mul(night.mul(-0.7).add(1));
  const joint = fract(units.y.mul(24));
  const brickUV = fract(units.x.mul(9).add(floor(units.y.mul(24)).mul(0.5)));
  const mortar = step(0.898, joint)
    .add(step(0.956, brickUV))
    .mul(style.x)
    .mul(smoothstep(19, 69, distance).oneMinus());
  const cornice = step(0.948, coord.y).mul(fade).mul(0.312);
  const lintel = step(0.799, coord.y).mul(step(0.852, coord.y).oneMinus()).mul(frame);
  const division = units.x.div(type.x);
  const bay = hash(floor(division).add(style.z.round()));
  const patina = mix(
    vec3(1),
    mix(vec3(0.57, 0.41, 0.34), vec3(1.384, 1.28, 1.21), bay),
    type.y.mul(0.94),
  );
  const ashlar = step(0.937, fract(units.y.mul(5)))
    .mul(type.z)
    .mul(0.26);
  const face = smoothstep(0.011, 0.052, fract(division)).mul(0.29).add(0.71);
  const stone = wall
    .mul(patina)
    .mul(face)
    .mul(ashlar.oneMinus())
    .mul(mortar.mul(0.41).add(1).add(cornice))
    .mul(mix(0.719, 1, smoothstep(0, 6, positionWorld.y)));
  const sill = smoothstep(0.08, 0.14, coord.y)
    .mul(smoothstep(0.14, 0.2, coord.y).oneMinus())
    .mul(frame);
  const trim = mix(stone, stone.mul(float(1.37).add(narrow.mul(0.22)).sub(wide.mul(0.43))), frame)
    .add(lintel.mul(0.086))
    .add(sill.mul(0.074))
    .add(rib.mul(0.174));
  const glow = mix(vec3(0.85, 0.66, 0.38), vec3(0.58, 0.775, 1), step(0.885, variation));

  const rim = smoothstep(0.979, 1.065, edge).mul(smoothstep(1.124, 1.21, edge).oneMinus());
  const bevel = point.x.mul(-0.37).add(point.y.mul(-0.58)).mul(rim).mul(0.681);
  const relief = trim.mul(bevel.add(1)).mul(float(1).sub(type.w.mul(0.145)));
  const granite = smoothstep(0.902, 1, point.y).mul(frame).mul(type.y.add(type.z));
  const accents = relief.add(granite.mul(vec3(0.226, 0.164, 0.107)));
  // Intersect the reflected ray with the three largest opposing spans.
  // The roof edge moves with the eye rather than with the window grid.
  const u = positionWorld.x.mul(outward.z).sub(positionWorld.z.mul(outward.x));
  let silhouette: Node<'float'> = float(0);
  let enclosure: Node<'float'> = float(0);
  for (const name of reflectedWalls) {
    const span = attribute(name, 'vec4');
    const hit = vec2(u, positionWorld.y).add(slope.mul(span.z));
    const dx = min(hit.x.sub(span.x), span.y.sub(hit.x));
    const dy = span.w.sub(hit.y);
    const footprint = fwidth(hit).max(0.58);
    const inside = smoothstep(footprint.x.negate(), footprint.x, dx).mul(
      smoothstep(footprint.y.negate(), footprint.y, dy),
    );
    const valid = step(0.5, span.z);
    silhouette = max(silhouette, inside.mul(valid));
    const street = min(u.sub(span.x), span.y.sub(u));
    const viewAngle = span.w.sub(positionWorld.y).div(span.z.max(1));
    enclosure = max(
      enclosure,
      smoothstep(-14, 16, street)
        .mul(smoothstep(-0.25, 1.24, viewAngle))
        .mul(valid),
    );
  }
  const sheltered = accents.mul(float(1).sub(enclosure.mul(0.36)));
  const glancing = front.div(distance.max(0.1)).oneMinus().pow2();
  const skyLight = mix(horizon, vec3(0.176, 0.356, 0.608), smoothstep(0, 1.6, slope.y));
  const reflection = mix(skyLight, vec3(0.054, 0.091, 0.134), silhouette);
  const strength = glancing.mul(0.39).add(0.16).add(style.y.mul(0.132));
  const mirror = reflection
    .mul(strength)
    .mul(variation.mul(0.19).add(0.814))
    .mul(night.mul(-0.968).add(1));
  material.colorNode = mix(sheltered, glass.mul(strength.oneMinus()), pane);
  const illuminated = glow.mul(lit).mul(litWall).mul(night).mul(0.798).mul(shade.mul(-0.72).add(1));
  material.emissiveNode = illuminated.add(mirror).mul(pane);
  material.roughnessNode = mix(0.903, 0.239, pane);
  material.metalnessNode = pane.mul(0.236);
  return { material, night, horizon };
}

export function buildFacades(blocks: readonly BlockDesign[], useNodes: boolean, retail = false) {
  // WebGPURenderer's WebGL2 backend runs the same TSL graph. The emergency
  // legacy WebGLRenderer path still gets solid vertex-coloured walls.
  const nodes = useNodes ? facadeShader() : null;
  const material =
    nodes?.material ?? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84 });
  const walls = new THREE.Mesh(wallGeometry(blocks, retail), material);
  walls.castShadow = walls.receiveShadow = true;
  return {
    walls,
    night: nodes?.night,
    update(glow: number, sky?: THREE.Color) {
      if (nodes) {
        nodes.night.value = glow;
        if (sky) nodes.horizon.value.copy(sky);
      }
    },
    dispose() {
      material.dispose();
      walls.geometry.dispose();
    },
  };
}
