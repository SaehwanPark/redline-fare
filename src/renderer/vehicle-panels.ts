import * as THREE from 'three';
import type { MeshBatch, Point } from './mesh-batch';

const white = 0xffffff;
const seal = 0x111924;
type Section = readonly [y: number, w: number, front: number, back: number, radius: number];
type Profile = (u: number, v: number) => Point;

// Share vertices while evaluating normals, then append the surface to its
// material batch. Adjacent panels keep their own normals at a genuine seam.
function panel(batch: MeshBatch, color: number, nx: number, ny: number, profile: Profile) {
  const vertices: number[] = [];
  const triangles: number[] = [];
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const index = vertices.length / 3;
      vertices.push(...profile(i / nx, j / ny));
      if (i === nx || j === ny) continue;
      const above = index + nx + 1;
      triangles.push(index, index + 1, above, above, index + 1, above + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  batch.add(geometry, color);
}

// Cross sections taper at each shoulder. Each corner sweeps a quarter
// circle joining the end panel to the side panel at a shared position.
function bodyBand(batch: MeshBatch, rows: readonly Section[], bow: number) {
  const n = rows.length - 1;
  const lid: number[] = [];
  const [y, , front, back] = rows[n]!;
  function wall(columns: number, profile: Profile) {
    panel(batch, white, columns, n, profile);
    // Close the deck with the actual curved boundary. Separate vertices
    // keep the upward normal independent of the shoulder.
    for (let i = 0; i < columns; i++) {
      lid.push(
        0,
        y,
        (front + back) * 0.5,
        ...profile(i / columns, 1),
        ...profile((i + 1) / columns, 1),
      );
    }
  }
  for (const end of [1, -1]) {
    wall(12, (u, v) => {
      const [y, w, a, b, r] = rows[Math.round(v * n)]!;
      const x = 2 * u - 1;
      return [end * x * (w - r), y, (end === 1 ? b : a) - end * bow * x * x];
    });
    // The sculpted lower flank below the shoulder is cut around both wheels.
    const side: Profile = (u, v) => {
      const [y, w, a, b, r] = rows[2 + Math.round(v * (n - 2))]!;
      const z = (a + b) * 0.5 - end * (u - 0.5) * (b - a - 2 * (r + bow));
      return [end * w, y, z];
    };
    panel(batch, white, 4, n - 2, side);
    lid.push(0, y, (front + back) * 0.5, ...side(0, 1), ...side(1, 1));
    for (const side of [1, -1]) {
      wall(5, (u, v) => {
        const [y, w, a, b, r] = rows[Math.round(v * n)]!;
        const angle = ((side === end ? u : 1 - u) * Math.PI) / 2;
        return [
          side * (w - r + r * Math.sin(angle)),
          y,
          (end === 1 ? b : a) - end * (bow + r * (1 - Math.cos(angle))),
        ];
      });
    }
  }
  const cap = new THREE.BufferGeometry();
  cap.setAttribute('position', new THREE.Float32BufferAttribute(lid, 3));
  cap.computeVertexNormals();
  batch.add(cap, white);
}

// The centre line and lighting mounts retain their original extrema.
export function buildShoulder(
  paint: MeshBatch,
  w: number,
  l: number,
  baseFront: number,
  baseRear: number,
) {
  const a = baseFront - 0.06,
    b = baseRear + 0.05;
  bodyBand(
    paint,
    [
      [-0.285, w - 0.006, -l + 0.015, l - 0.01, 0.158],
      [-0.225, w, -l + 0.004, l - 0.003, 0.15],
      [-0.164, w, -l, l, 0.146],
      [-0.108, w - 0.008, -l + 0.014, l - 0.003, 0.148],
      [-0.074, w - 0.026, -l + 0.055, l - 0.015, 0.14],
      [-0.053, w - 0.045, -l + 0.112, l - 0.024, 0.133],
      [-0.021, w - 0.081, a, b, 0.12],
    ],
    0.026,
  );
}

export function rearValance(paint: MeshBatch, w: number, l: number) {
  // A crown across the bumper catches the lower horizon. Sink the centre
  // behind the plate and roll the shoulders into the two rear quarters.
  const sections = [
    [-0.67, 0.103, -0.053],
    [-0.64, 0.05, -0.012],
    [-0.598, 0.026, 0.004],
    [-0.53, 0.018, 0.01],
    [-0.44, 0.017, 0.009],
    [-0.377, 0.02, -0.001],
    [-0.331, 0.05, -0.009],
    [-0.3, 0.093, -0.034],
  ] as const;
  panel(paint, 0xd6ddea, 28, sections.length - 1, (u, v) => {
    const [y, offset, z] = sections[Math.round(v * (sections.length - 1))]!;
    const t = 2 * u - 1;
    const recess =
      0.024 * Math.max(0, 1 - ((y + 0.475) / 0.15) ** 2) * Math.max(0, 1 - (t / 0.45) ** 4);
    return [t * (w - offset), y, l + z - 0.018 * t * t - 0.13 * t ** 12 - recess];
  });
  for (const side of [-1, 1]) {
    panel(paint, 0xd6ddea, 3, sections.length - 1, (u, v) => {
      const [y, offset, z] = sections[Math.round(v * (sections.length - 1))]!;
      const t = side > 0 ? u : 1 - u;
      return [side * (w - offset - 0.01 * t * t), y, l + z - 0.148 - t * (0.206 + z)];
    });
  }
}

export function buildCabin(
  paint: MeshBatch,
  glass: MeshBatch,
  trim: MeshBatch,
  w: number,
  roof: number,
  baseFront: number,
  baseRear: number,
  topFront: number,
  topRear: number,
  lip: number,
  hatch: boolean,
) {
  const span = (v: number) => w - 0.075 - 0.147 * v + 0.035 * 4 * v * (1 - v);
  const high = (v: number) => -0.026 + (roof - 0.004) * v;
  const radius = (v: number) => 0.13 - 0.025 * v;
  // Compound curvature changes the reflected skyline across the pane and
  // rolls it gently over the hatch, including while the vehicle pitches.
  function pane(u: number, v: number, end: number): Point {
    const back = end > 0;
    const start = back ? baseRear : baseFront,
      finish = back ? topRear : topFront;
    const bulge = back && hatch ? 0.058 : 0.04;
    const sweep = back ? 0.112 : 0.061;
    const z = start + (finish - start) * v + end * (4 * bulge * v * (1 - v) - sweep * u * u);
    return [u * (span(v) - radius(v)), high(v), z];
  }
  for (const end of [1, -1]) {
    panel(glass, white, 16, 8, (u, v) => pane(end * (u * 2 - 1), v, end));
    for (const edge of [0, 1]) {
      panel(trim, seal, 16, 1, (u, v) => {
        const [x, y, z] = pane(
          end * (2 * u - 1),
          edge === 0 ? v * 0.034 : 1 - (1 - v) * 0.042,
          end,
        );
        return [x, y, z + end * 0.003];
      });
    }
    for (const side of [1, -1]) {
      panel(paint, white, 6, 8, (u, v) => {
        const [x, y, z] = pane(side, v, end);
        const a = ((side === end ? u : 1 - u) * Math.PI) / 2;
        return [x + side * radius(v) * Math.sin(a), y, z - end * radius(v) * (1 - Math.cos(a))];
      });
      panel(trim, seal, 1, 8, (u, v) => {
        const [x, y, z] = pane(side * (0.976 + 0.024 * (side === end ? u : 1 - u)), v, end);
        return [x, y, z + 0.003 * end];
      });
    }
  }
  for (const side of [1, -1]) {
    panel(glass, white, 6, 8, (u, v) => {
      const front = pane(side, v, -1)[2] + radius(v);
      const back = pane(side, v, 1)[2] - radius(v);
      return [side * span(v), high(v), front + (back - front) * (side > 0 ? 1 - u : u)];
    });
  }

  // Heater traces lie on the curved rear pane. Keep them under a pixel wide
  // at normal chase distance so they do not obscure the reflected horizon.
  for (let row = 1; row <= 5; row++) {
    panel(trim, 0x39414b, 16, 1, (u, v) => {
      const [x, y, z] = pane((u * 2 - 1) * 0.958, 0.105 + 0.137 * row + 0.007 * v, 1);
      return [x, y, z + 0.002];
    });
  }
  // Slightly arched roof with a rolled edge. The skirt meets the glazing
  // below the lip and covers the gap above the hatch's centre stop lamp.
  // The old 135 mm C-pillar ended 22 mm below the roof datum. Carry
  // its uppermost corner into the crown instead of leaving a raised tab.
  const rake = baseRear - topRear - 0.019;
  const rise = roof + 0.003;
  const corner = (0.0675 * (0.139 + rake)) / Math.hypot(0.139, rise, rake);
  const crown = corner - 0.042;
  const cap: Profile = (u, v) => {
    const a = 2 * u - 1,
      b = 1 - 2 * v;
    const front = topFront - 0.02;
    return [
      a * (w - 0.201 - 0.035 * b ** 8),
      roof +
        0.02 +
        crown * (1 - a * a) * (1 - b * b) -
        0.036 * a * a -
        0.02 * a ** 8 -
        0.02 * b * b -
        0.01 * b ** 8,
      (lip + front) * 0.5 + b * ((lip - front) * 0.5 - 0.074 * a ** 8),
    ];
  };
  panel(paint, white, 18, 12, cap);
  for (const side of [0, 1]) {
    // Shallow drainage channels run alongside the roof, stopping short of the spoiler.
    panel(trim, 0x52647a, 1, 12, (u, v) => {
      const [x, y, z] = cap((side ? 0.93 : 0.055) + u * 0.015, 0.085 + v * 0.84);
      return [x, y + 0.002, z];
    });
    const edge = (p: Point, t: number): Point => [
      p[0] * (1 + 0.008 * (1 - t)),
      roof - 0.067 + (p[1] - roof + 0.067) * t,
      p[2],
    ];
    panel(paint, white, 18, 1, (u, v) => edge(cap(side ? 1 - u : u, side), v));
    panel(paint, white, 12, 1, (u, v) => edge(cap(side, side ? u : 1 - u), v));
  }
  if (hatch) {
    panel(trim, seal, 6, 1, (u, v) => {
      const x = -0.17 + 0.538 * u;
      const t = (0.035 + 0.099 * u + 0.018 * v) / (roof - 0.004);
      const [, y, z] = pane(x / (span(t) - radius(t)), t, 1);
      return [x, y, z + 0.012];
    });
  }
}
