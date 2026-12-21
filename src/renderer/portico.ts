import * as THREE from 'three';
import type { LandmarkDef } from '../shared/city-pack';
import { MeshBatch, type Point } from './mesh-batch';
import { panels } from './portico-atlas';

type Panel = keyof typeof panels;
type Marks = Map<number, Panel | 'groove'>;
type Face = ReturnType<typeof elevation>;
const bronze = 0x60442f;
const patina = 0x29414a;
const brass = 0xc79349;

// Local x reads left to right from the street. Positive z faces the driver.
function elevation(lm: LandmarkDef, side: number, wall: MeshBatch, glow: MeshBatch, marks: Marks) {
  const angle = (side * Math.PI) / 2;
  const c = Math.round(Math.cos(angle)),
    s = Math.round(Math.sin(angle));
  const span = side % 2 ? lm.halfLengthZ : lm.halfWidthX;
  const depth = side % 2 ? lm.halfWidthX : lm.halfLengthZ;
  function pos(x: number, y: number, z: number): Point {
    return [c * x + s * (depth + z), y, c * (depth + z) - s * x];
  }
  function box(
    ink: number,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    batch = wall,
  ) {
    batch.box(ink, side % 2 ? [d, h, w] : [w, h, d], pos(x, y, z));
  }
  function art(tile: Panel, ink: number, w: number, h: number, x: number, y: number, z: number) {
    marks.set(wall.vertexCount, tile);
    const a = x - w / 2,
      b = x + w / 2,
      low = y - h / 2,
      high = y + h / 2;
    wall.quad(ink, pos(a, low, z), pos(b, low, z), pos(b, high, z), pos(a, high, z));
  }
  const station = lm.kind === 'station_30th';
  return {
    pos,
    box,
    art,
    marks,
    angle,
    span,
    wall,
    station,
    glow,
    height: lm.heightM,
    base: 3.454,
    stone: station ? 0xd3cdc1 : 0xdab07f,
    edge: station ? 0xe4ded3 : 0xf2d499,
    recess: station ? 0x767679 : 0x895939,
  };
}

function column(f: Face, x: number, top: number) {
  const { pos, wall, stone, edge, recess, box, base, station } = f;
  const z = -1.56,
    radius = station ? 1.036 : 0.813;
  const foot = base + 1.25;
  const height = top - foot - 1.31;
  box(stone, 2.58 * radius, 0.941, 2.58 * radius, x, base + 0.47, z);
  for (const [y, r, h, ink] of [
    [base + 0.928, 1.24, 0.172, recess],
    [base + 1.071, 1.225, 0.242, edge],
    [base + 1.226, 1.116, 0.17, stone],
    [top - 1.346, 1, 0.222, edge],
    [top - 1.143, 1.027, 0.203, recess],
  ] as const)
    wall.add(
      new THREE.CylinderGeometry(radius * r, radius * r, h, 16).translate(...pos(x, y, z)),
      ink,
    );
  const shaft = new THREE.CylinderGeometry(radius * 0.9, radius, height, 32, 1, true);
  const vertices = shaft.getAttribute('position');
  for (let i = 0; i < vertices.count; i++) {
    if ((i % 33) % 2) {
      vertices.setX(i, vertices.getX(i) * 0.944);
      vertices.setZ(i, vertices.getZ(i) * 0.944);
    }
  }
  const fluted = shaft.toNonIndexed();
  const index = shaft.index;
  if (!index) throw Error('Column fluting requires indexed cylinder rings');
  for (let i = 0; i < index.count; i++)
    if ((index.getX(i) % 33) % 2) f.marks.set(wall.vertexCount + i, 'groove');
  fluted.computeVertexNormals();
  wall.add(fluted.translate(...pos(x, foot + height / 2, z)), stone);
  shaft.dispose();
  wall.add(
    new THREE.CylinderGeometry(radius * 1.41, radius, 0.861, 12).translate(
      ...pos(x, top - 0.663, z),
    ),
    edge,
  );
  box(stone, 2.94 * radius, 0.248, 2.93 * radius, x, top - 0.118, z);
  for (const k of [-1, 1]) {
    wall.add(
      new THREE.CylinderGeometry(0.316, 0.316, 0.64, 10)
        .rotateX(Math.PI / 2)
        .rotateY(f.angle)
        .translate(...pos(x + k * radius, top - 0.547, z + radius)),
      stone,
    );
    box(recess, 0.142, 0.375, 0.13, x + k * radius * 0.58, top - 0.652, z + radius * 1.213);
  }
  box(0xffcd85, 1.56 * radius, 0.082, 0.087, x, base + 0.233, z + 1.31 * radius, f.glow);
}

function gable(f: Face, span: number, base: number) {
  const { wall, pos, box, edge, stone, recess } = f;
  const apex = base + span * 0.16;
  const slant = Math.atan2(apex - base, span);
  const length = Math.hypot(span, apex - base);
  wall.quad(
    recess,
    pos(-span, base, -0.462),
    pos(span, base, -0.462),
    pos(0.071, apex, -0.462),
    pos(-0.071, apex, -0.462),
  );
  box(stone, span * 2, 0.21, 0.82, 0, base, -0.31);
  for (const k of [-1, 1]) {
    for (const [y, d, h, ink] of [
      [0, 1.42, 0.394, edge],
      [0.257, 1.712, 0.18, 0x934532],
    ] as const) {
      wall.add(
        new THREE.BoxGeometry(length + 0.58, h, d)
          .rotateZ(-k * slant)
          .rotateY(f.angle)
          .translate(...pos((k * span) / 2, (base + apex) / 2 + y, -0.32)),
        ink,
      );
    }
    for (let j = 1; j <= 9; j++) {
      const h = (apex - base) * (1 - j / 11) * 0.65;
      box(
        j % 3 ? brass : 0x427275,
        span * 0.055,
        h,
        0.135,
        (k * j * span) / 11,
        base + h / 2 + 0.128,
        -0.352,
      );
    }
  }
  wall.add(
    new THREE.CylinderGeometry(0.748, 0.748, 0.27, 16)
      .rotateX(Math.PI / 2)
      .rotateY(f.angle)
      .translate(...pos(0, base + (apex - base) * 0.431, -0.28)),
    brass,
  );
}

// The four lights are centred on the warm pools in the forecourt tile.
// The canopy and fittings stay above the collision face of all cars.
function canopy(f: Face, width: number) {
  const { wall, box, pos, base } = f;
  const half = width * 0.75;
  const run = width * 0.337;
  f.marks.set(wall.vertexCount, 'forecourt');
  wall.quad(
    0xffffff,
    pos(-half, 0.009, run),
    pos(half, 0.009, run),
    pos(half, 0.009, 0),
    pos(-half, 0.009, 0),
  );
  box(0x45392a, width + 0.61, 0.35, 2.68, 0, base + 0.027, 1.069);
  box(0xffc577, width, 0.077, 0.109, 0, base - 0.124, 2.415, f.glow);
  for (const k of [-1, 1]) {
    box(patina, 0.147, 0.148, 2.171, k * width * 0.455, base - 0.194, 1.02);
    box(brass, 0.131, 0.206, 0.19, k * width * 0.455, base + 0.013, 2.45);
  }
  for (const i of [-3, -1, 1, 3]) {
    const x = (width * i) / 8;
    box(bronze, 0.413, 0.202, 0.413, x, 3.23, 1.586);
    box(patina, 0.725, 0.096, 0.725, x, 3.112, 1.586);
    box(0xffdca6, 0.579, 0.156, 0.579, x, 2.989, 1.586, f.glow);
    box(brass, 0.643, 0.041, 0.643, x, 2.898, 1.586);
  }
}

function streetFront(f: Face) {
  const { box, art, span, station, height, stone, edge, recess, base } = f;
  const major = station ? span > 30 : span < 30;
  const bays = station ? (major ? 7 : 5) : major ? 5 : 7;
  const step = station ? (major ? 6.82 : 6.248) : 5.97;
  const width = bays * step;
  const top = station ? 24.54 : 20.516;
  const count = 2 * Math.round(span / 5.64);
  const bay = (span * 2) / count;
  // Flush stone, glazing and thresholds from ground level to the first cornice.
  for (let j = 0; j < count; j++) {
    const x = -span + (j + 0.5) * bay;
    const entry = Math.abs(x) < bay * (major ? 1.9 : 0.96);
    art(entry ? 'entry' : 'ashlar', entry ? 0xffffff : stone, bay, base, x, base / 2, 0);
  }
  for (const [y, h, d, ink] of [
    [base - 0.393, 0.188, 0.189, recess],
    [base - 0.186, 0.326, 0.52, edge],
    [top + 0.16, 0.389, 1.42, stone],
    [top + 0.414, 0.148, 1.28, recess],
    [top + 1.135, 1.338, 1.11, stone],
    [top + 1.85, 0.16, 1.31, recess],
    [top + 2.067, 0.32, 1.61, edge],
  ] as const)
    box(ink, span * 2 + 0.21, h, d, 0, y, -0.144);
  canopy(f, bay * (major ? 4 : 2));
  for (let i = 0; i <= bays; i++) {
    const x = step * i - width / 2;
    column(f, x, top);
    if (i === bays) continue;
    const y = (top + base) * 0.5;
    box(recess, step, top - base, 0.285, x + step / 2, y, -4.17);
    art(
      station ? 'glass' : 'lattice',
      0xffffff,
      step - 0.381,
      top - base - 1.521,
      x + step / 2,
      y,
      -3.98,
    );
    if (!station && major && (i === 0 || i === bays - 1)) {
      const u = x + step / 2;
      box(bronze, 4.07, 0.175, 0.19, u, top - 1.017, -0.015);
      art('banner', 0xffffff, 3.746, 11.265, u, top - 6.708, 0.008);
      box(0x772721, 3.73, 11.24, 0.08, u, top - 6.708, -0.038);
    }
  }
  const wing = span - width / 2 - 1.84;
  const n = Math.round(wing / 5.924);
  for (const k of [-1, 1]) {
    const mid = k * (span - wing / 2);
    box(stone, wing + 0.09, top - base, 4.45, mid, (base + top) / 2, -2.234);
    for (let j = 0; j < n; j++) {
      const at = k * (span - ((j + 0.5) * wing) / n);
      const inset = (wing / n) * 0.647;
      const windowHeight = top - base - 3.904;
      const y = (base + top) / 2 + 0.17;
      art('lattice', 0xffffff, inset, windowHeight, at, y, 0.063);
      for (const side of [-1, 1]) {
        box(edge, inset + 0.928, 0.413, 0.681, at, y + side * (windowHeight / 2 + 0.15), 0.078);
        box(recess, 0.312, windowHeight, 0.438, at + side * (inset / 2 + 0.042), y, 0.072);
      }
      if (station)
        for (let k = -1; k <= 1; k++)
          box(edge, 0.113, windowHeight, 0.366, at + (k * inset) / 4, y, 0.106);
    }
  }
  box(patina, width + 3.96, 1.718, 0.357, 0, top + 1.057, 0.354);
  art(
    station ? 'station' : 'museum',
    0xffffff,
    station ? 21.94 : 22.681,
    1.67,
    0,
    top + 1.04,
    0.545,
  );
  for (let j = -Math.floor(span) + 1; j < span - 1; j += 1.204)
    box(stone, 0.521, 0.296, 0.324, j, top + 2.309, 0.214);
  if (station) {
    box(edge, span * 2, 1.843, 1.66, 0, height - 2, -1.91);
    box(patina, span * 2 + 0.126, 0.214, 1.86, 0, height - 1.075, -1.81);
    box(bronze, 4.186, 4.253, 1.53, 0, top - 1.795, 0.047);
    art('emblem', 0xffffff, 4.081, 4.081, 0, top - 1.796, 0.824);
  } else gable(f, width / 2 + 3.158, top + 2.517);
}

export function portico(lm: LandmarkDef, glow: MeshBatch) {
  const wall = new MeshBatch();
  const marks: Marks = new Map();
  for (let i = 0; i < 4; i++) streetFront(elevation(lm, i, wall, glow, marks));
  const { halfWidthX: w, halfLengthZ: l, heightM: h } = lm;
  const station = lm.kind === 'station_30th';
  const stone = station ? 0xccc6b8 : 0xd1a477;
  wall.box(0x392d26, [2 * w - 0.33, 0.46, 2 * l - 0.33], [0, 3.194, 0]);
  const ceiling = station ? h - 2 : 22.38;
  wall.box(0x493937, [2 * w - 8.287, ceiling - 3.3, 2 * l - 8.287], [0, (ceiling + 3.3) / 2, 0]);
  wall.box(stone, [2 * w - 0.05, 2.286, 2 * l - 0.05], [0, station ? 25.658 : 21.593, 0]);
  wall.box(
    stone,
    [2 * w - 2.684, station ? 4.754 : 1.05, 2 * l - 2.684],
    [0, station ? 28.359 : 23.002, 0],
  );
  if (!station) {
    wall.add(
      new THREE.ConeGeometry(1, 4.221, 4)
        .rotateY(Math.PI / 4)
        .scale(w * 1.361, 1, l * 1.347)
        .translate(0, 25.316, 0),
      0x864c39,
    );
  } else {
    wall.box(patina, [2 * w - 7.25, 0.469, 2 * l - 7.25], [0, h - 0.836, 0]);
  }
  const g = wall.build();
  const p = g.getAttribute('position');
  const uv = new THREE.Float32BufferAttribute(new Float32Array(p.count * 2), 2);
  for (let i = 0; i < p.count; i++) {
    const tile = marks.get(i);
    if (!tile || tile === 'groove') {
      uv.setXY(i, tile ? 0.95 : 0.986, 1 - Math.min(0.973, Math.abs(p.getY(i) - 3.7) / 18 + 0.016));
      continue;
    }
    const [x, y, width, height] = panels[tile];
    for (const [k, corner] of [0, 1, 2, 0, 2, 3].entries()) {
      const right = corner === 1 || corner === 2;
      uv.setXY(
        i + k,
        (x + (right ? width - 3 : 3)) / 2048,
        1 - (y + (corner < 2 ? height - 3 : 3)) / 1024,
      );
    }
    i += 5;
  }
  g.setAttribute('uv', uv);
  return g;
}
