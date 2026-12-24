import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  attribute,
  cameraPosition,
  dot,
  positionWorld,
  reflectVector,
  smoothstep,
  uniform,
  vec3,
} from 'three/tsl';
import { valleyBuildings } from './haruna-valley';
import type { relief } from './circuit-relief';
import type { Station, Track } from '../shared/circuit/track';
import { edge } from '../shared/circuit/ribbon';
import type { CircuitBatches } from './circuit-batches';
import { offset } from './circuit-location';
import { MeshBatch, type Disposable } from './mesh-batch';

// Build from the downhill reference once, including signs facing back uphill.
// A sustained change of tangent locates blind corners in either direction.
export function mirrorSites({ points }: Track) {
  const sites: { index: number; side: number }[] = [];
  let last = -100;
  const strength = (i: number) => {
    const a = points[i - 6]!,
      b = points[i + 6]!;
    return Math.atan2(b.rz * a.rx - a.rz * b.rx, b.rx * a.rx + b.rz * a.rz);
  };
  for (let i = 12; i < points.length - 12; i++) {
    const turn = strength(i);
    if (i - last < 21 || Math.abs(turn) < 0.84) continue;
    let peak = true;
    for (let j = -5; j <= 5; j++) if (Math.abs(strength(i + j)) > Math.abs(turn)) peak = false;
    if (!peak) continue;
    sites.push({ index: i, side: turn > 0 ? -1 : 1 });
    last = i;
  }
  return sites;
}

function face(p: Station, side: number, r: number, flip = 1) {
  return (x: number, h: number, z = 0) => offset(p, r + x * side, h, z * flip);
}

function bendBoard(metal: MeshBatch, film: MeshBatch, p: Station, side: number, flip: number) {
  const r = edge(p, side * 4) + side * 0.85;
  const at = face(p, side, r, flip);
  metal.box(0x888884, [0.088, 2.3, 0.088], at(0, 0.99));
  metal.quad(0x343b40, at(-0.41, 1.44), at(0.41, 1.44), at(0.41, 2.54), at(-0.41, 2.54));
  film.quad(
    0xffe9a1,
    at(-0.373, 1.48, 0.012),
    at(0.373, 1.48, 0.012),
    at(0.373, 2.5, 0.012),
    at(-0.373, 2.5, 0.012),
  );
  for (const sign of [-1, 1])
    film.quad(
      0xca2816,
      at(-0.325, 1.99, 0.024),
      at(0.084, 1.99, 0.024),
      at(0.326, 1.99 + sign * 0.466, 0.024),
      at(-0.053, 1.99 + sign * 0.466, 0.024),
    );
}

function mirror(metal: MeshBatch, glass: MeshBatch, p: Station, side: number) {
  const r = edge(p, side * 4) + side * 0.62;
  const angle = Math.atan2(-p.rx * side, -p.rz * side);
  metal.box(0xed5919, [0.095, 3.62, 0.095], offset(p, r, 1.43));
  for (const h of [1.38, 1.76, 2.14]) metal.box(0xf7e6c7, [0.109, 0.162, 0.109], offset(p, r, h));
  const pos = offset(p, r - side * 0.11, 3.02);
  metal.add(
    new THREE.CylinderGeometry(0.582, 0.576, 0.187, 24)
      .rotateX(Math.PI / 2)
      .rotateY(angle)
      .translate(...pos),
    0xee5815,
  );
  metal.add(
    new THREE.TorusGeometry(0.516, 0.031, 6, 24)
      .translate(0, 0, 0.101)
      .rotateY(angle)
      .translate(...pos),
    0x292e32,
  );
  const cap = new THREE.SphereGeometry(0.82, 24, 7, 0, Math.PI * 2, 0, 0.67);
  glass.add(
    cap
      .rotateX(Math.PI / 2)
      .translate(0, 0, -0.54)
      .rotateX(0.09)
      .rotateY(angle)
      .translate(...pos),
    0xe0e8f1,
  );
}

// A shield on both approaches. The numerals are geometry, with no dependency
// on a font atlas, image download or a per-sign draw call.
function routeNumber(metal: MeshBatch, film: MeshBatch, p: Station, side: number) {
  const r = edge(p, 4 * side) + 1.2 * side;
  const at = face(p, side, r);
  metal.box(0x767e82, [0.12, 3.63, 0.12], at(0, 1.58));
  for (const dir of [-1, 1]) {
    function shield(size: number, depth: number, tint: number) {
      const point = (i: number) =>
        at(
          size * Math.sin((i * Math.PI) / 3),
          3.26 + size * Math.cos((i * Math.PI) / 3),
          depth * dir,
        );
      for (let i = 0; i < 6; i++)
        film.quad(tint, at(0, 3.26, depth * dir), point(i), point(i + 1), at(0, 3.26, depth * dir));
    }
    shield(0.938, 0.091, 0xe8f3ef);
    shield(0.882, 0.104, 0x1557b6);
    const digit = (x: number, y: number, w: number, h: number) => {
      const slash = (dx: number, dy: number) =>
        at(-(x + dx) * side * dir, 3.26 + y + dy, 0.12 * dir);
      film.quad(
        0xfffdfa,
        slash(-w / 2, -h / 2),
        slash(w / 2, -h / 2),
        slash(w / 2, h / 2),
        slash(-w / 2, h / 2),
      );
    };
    for (const x of [-0.261, 0.261]) {
      for (const y of [-0.319, 0, 0.319]) digit(x, y, 0.412, 0.113);
      digit(x + 0.148, 0, 0.116, 0.544);
    }
  }
}

export function roadsideGeometry(track: Track, field: ReturnType<typeof relief>) {
  const metal = new MeshBatch(),
    film = new MeshBatch(),
    glass = new MeshBatch();
  const sites = mirrorSites(track);
  let count = 0;
  for (let i = 3; i < track.points.length - 2; i += 5) {
    const p = track.points[i]!;
    if (i % 10 !== 3 && (p.s < 1210 || p.s > 8430)) continue;
    for (const side of [-1, 1]) {
      const r = edge(p, 4 * side) + side * 0.22;
      metal.box(0x495355, [0.082, 0.63, 0.082], offset(p, r, 1.18));
      const at = face(p, side, r);
      metal.quad(0x252829, at(-0.124, 1.25), at(0.124, 1.25), at(0.124, 1.53), at(-0.124, 1.53));
      for (const dir of [-1, 1])
        film.quad(
          side === dir ? 0xff8711 : 0xf9f6e0,
          at(-0.093, 1.29, dir * 0.055),
          at(0.093, 1.29, dir * 0.055),
          at(0.093, 1.496, dir * 0.055),
          at(-0.093, 1.496, dir * 0.055),
        );
      count++;
    }
    if (i % 350 === 203) routeNumber(metal, film, p, 1);
  }
  for (const { index, side } of sites) {
    mirror(metal, glass, track.points[index]!, side);
    for (const offset of [-7, -4, 4, 7])
      bendBoard(metal, film, track.points[index + offset]!, side, Math.sign(offset));
  }
  const windows = new MeshBatch();
  const houses = valleyBuildings(field, metal, windows);
  return {
    metal: metal.build(),
    film: film.build(),
    glass: glass.build(),
    windows: windows.build(),
    houses,
    mirrors: sites.length,
    posts: count,
  };
}

export function harunaRoadside(
  track: Track,
  field: ReturnType<typeof relief>,
  scene: THREE.Scene,
  batches: CircuitBatches,
  resources: Disposable[],
) {
  const { metal, film, glass, windows } = roadsideGeometry(track, field);
  function add(name: string, geo: THREE.BufferGeometry, mat: THREE.Material) {
    batches.add(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    scene.add(mesh);
    resources.push(geo, mat);
  }
  add(
    'Haruna supports',
    metal,
    new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
  );
  const rooms = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  add('Ikaho rooms', windows, rooms);
  const night = uniform(0);
  const retro = new MeshStandardNodeMaterial({
    vertexColors: true,
    roughness: 0.55,
    side: THREE.DoubleSide,
  });
  const near = smoothstep(25, 155, positionWorld.sub(cameraPosition).length()).oneMinus();
  retro.emissiveNode = attribute('color', 'vec3').mul(near.mul(0.86).add(0.21)).mul(night);
  add('Haruna reflectors', film, retro);
  const convex = new MeshStandardNodeMaterial({
    color: 0xf0f5f6,
    metalness: 0.97,
    roughness: 0.18,
  });
  const player = uniform(new THREE.Vector3()),
    rival = uniform(new THREE.Vector3());
  function glint(pos: typeof player) {
    const ray = pos.sub(positionWorld);
    return smoothstep(0.991, 0.9999, dot(ray.normalize(), reflectVector)).mul(
      smoothstep(12, 70, ray.length()).oneMinus(),
    );
  }
  convex.emissiveNode = vec3(1, 0.91, 0.78)
    .mul(glint(player).add(glint(rival)))
    .mul(night.mul(2.2).add(0.15));
  add('Haruna mirrors', glass, convex);
  return (
    light: number,
    position: THREE.Vector3,
    other?: Readonly<{ x: number; y: number; z: number }>,
  ) => {
    night.value = light;
    rooms.color.setScalar(0.08 + light * 1.38);
    player.value.copy(position);
    if (other) rival.value.copy(other);
    else rival.value.set(0, -1000, 0);
  };
}
