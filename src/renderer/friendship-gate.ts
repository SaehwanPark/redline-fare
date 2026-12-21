import * as THREE from 'three';
import type { LandmarkDef } from '../shared/city-pack';
import { landmarkParts } from '../shared/landmark-parts';
import type { MeshBatch, Point } from './mesh-batch';

const gilt = 0xe6aa4d;
const blue = 0x193963;
const lacquer = 0xa81220;
const jade = 0x168078;

// Each tile strip rises toward both the ridge and the swept corner.
// The underside and gold trim share the very same curves.
function roof(wall: MeshBatch, span: number, depth: number, y: number, rise: number) {
  const half = Math.round(span / 0.269);
  for (const side of [-1, 1]) {
    const point = (i: number, v: number, offset = 0): Point => {
      const u = i / half;
      return [
        side * span * (1 - 0.18 * v) * u,
        y + rise * (v * v * 0.69 + v * 0.31 + (0.77 - 0.54 * v) * u ** 6) + offset,
        side * depth * (1 - v),
      ];
    };
    for (let i = -half; i < half; i++) {
      for (let j = 0; j < 4; j++) {
        const a = j / 4,
          b = (j + 1) / 4;
        const up = (index: number) => (index % 2 ? 0.073 : 0);
        wall.quad(
          i % 2 ? 0x0e5863 : 0x238481,
          point(i, a, up(i)),
          point(i + 1, a, up(i + 1)),
          point(i + 1, b, up(i + 1)),
          point(i, b, up(i)),
        );
        wall.quad(
          i % 2 ? 0x59261e : 0x793120,
          point(i, a, -0.218),
          point(i, b, -0.218),
          point(i + 1, b, -0.218),
          point(i + 1, a, -0.218),
        );
        if (Math.abs(i + 0.5) === half - 0.5) {
          const end = Math.sign(i) * half;
          const low = i < 0 ? b : a,
            high = i < 0 ? a : b;
          wall.quad(
            gilt,
            point(end, low, -0.218),
            point(end, high, -0.218),
            point(end, high, 0.107),
            point(end, low, 0.107),
          );
        }
      }
      wall.quad(
        gilt,
        point(i, 0, -0.218),
        point(i + 1, 0, -0.218),
        point(i + 1, 0, -0.11),
        point(i, 0, -0.11),
      );
      wall.quad(
        i % 2 ? jade : 0x217e8b,
        point(i, 0, -0.11),
        point(i + 1, 0, -0.11),
        point(i + 1, 0, 0.091),
        point(i, 0, 0.091),
      );
      wall.quad(
        0x985022,
        point(i, 1, 0),
        point(i + 1, 1, 0),
        point(i + 1, 1, 0.2),
        point(i, 1, 0.2),
      );
      wall.quad(
        gilt,
        point(i, 1, 0.2),
        point(i + 1, 1, 0.2),
        point(i + 1, 1, 0.258),
        point(i, 1, 0.258),
      );
    }
    for (const k of [-1, 1]) {
      const [x, top, z] = point(k * half, 0);
      wall.add(
        new THREE.ConeGeometry(0.19, 0.84, 6)
          .rotateZ(-side * k * 0.48)
          .translate(x, top + 0.331, z),
        gilt,
      );
    }
  }
}

function pendant(wall: MeshBatch, glow: MeshBatch, x: number, y: number, z: number) {
  wall.box(0x653526, [0.041, 1.27, 0.041], [x, y + 0.54, z]);
  glow.add(new THREE.SphereGeometry(0.447, 14, 8).scale(1, 1.24, 1).translate(x, y, z), 0xf22716);
  for (const side of [-1, 1]) {
    wall.add(
      new THREE.CylinderGeometry(0.241, 0.241, 0.123, 10).translate(x, y + side * 0.523, z),
      gilt,
    );
    glow.add(
      new THREE.CylinderGeometry(0.431, 0.431, 0.042, 14).translate(x, y + side * 0.157, z),
      0xff9931,
    );
  }
  wall.add(new THREE.CylinderGeometry(0.043, 0.106, 0.432, 6).translate(x, y - 0.777, z), lacquer);
}

// A band of openwork brackets joins the arcade and its smaller upper pavilion.
function brackets(wall: MeshBatch, half: number, y: number, depth: number) {
  for (let k = -half; k <= half; k++) {
    const x = k * 0.934;
    wall.box(jade, [0.286, 0.53, 1.52 * depth], [x, y, 0]);
    wall.box(gilt, [0.54, 0.108, 1.64 * depth], [x, y + 0.105, 0]);
    wall.box(blue, [0.764, 0.162, 1.81 * depth], [x, y + 0.23, 0]);
    wall.box(lacquer, [0.16, 0.239, 1.922 * depth], [x, y + 0.408, 0]);
  }
  wall.box(lacquer, [half * 1.94 + 0.74, 0.235, 1.27 * depth], [0, y - 0.338, 0]);
}

export function friendshipGate(lm: LandmarkDef, wall: MeshBatch, glow: MeshBatch) {
  const sides = landmarkParts(lm);
  const beam = lm.heightM * 0.56;
  const width = 2 * sides[1]!.x + 1.89;
  for (const { x, width: w, height, length } of sides) {
    // Continuous square stone at bumper height, matching the two separate solids.
    wall.box(0x80776b, [w, height, length], [x, height / 2, 0]);
    for (const h of [0.16, 0.38, 1.57, 1.81])
      wall.box(
        h < 0.3 || h > 1.7 ? 0xc4b59e : 0x574d45,
        [w + 0.002, h < 0.3 || h > 1.7 ? 0.22 : 0.062, length + 0.002],
        [x, h, 0],
      );
    const pillar = beam + 0.45 - height;
    wall.add(
      new THREE.CylinderGeometry(0.609, 0.773, pillar, 20).translate(x, height + pillar / 2, 0),
      lm.primaryColorHex,
    );
    for (const h of [height + 0.157, height + 0.411, beam - 1.075, beam - 0.824]) {
      const r = h < 3 ? 0.812 : 0.693;
      wall.add(new THREE.CylinderGeometry(r, r, 0.114, 20).translate(x, h, 0), gilt);
    }
    wall.box(blue, [1.57, 0.422, 1.585], [x, beam - 0.579, 0]);
    wall.box(gilt, [1.913, 0.171, 1.813], [x, beam - 0.323, 0]);
    for (const side of [-1, 1]) {
      wall.add(
        new THREE.BoxGeometry(2.64, 0.26, 0.579)
          .rotateZ(side * 0.616)
          .translate(x + side, beam - 0.694, 0),
        lacquer,
      );
      if (side * x > 0) continue;
      pendant(wall, glow, x + side * 2.29, beam - 1.26, 0);
    }
  }
  wall.box(blue, [width, 1.063, 2.016], [0, beam + 0.193, 0]);
  for (const h of [-0.438, 0.722]) {
    wall.box(lacquer, [width + 1.28, 0.21, 2.383], [0, beam + h, 0]);
    wall.box(gilt, [width + 1.04, 0.055, 2.405], [0, beam + h - 0.093, 0]);
  }
  for (const side of [-1, 1]) {
    for (let k = -8; k <= 8; k++) {
      const x = k * 0.927,
        y = beam + 0.153;
      wall.add(
        new THREE.BoxGeometry(0.61, 0.61, 0.17).rotateZ(Math.PI / 4).translate(x, y, side * 1.032),
        gilt,
      );
      wall.add(
        new THREE.BoxGeometry(0.458, 0.458, 0.116)
          .rotateZ(Math.PI / 4)
          .translate(x, y, side * 1.103),
        jade,
      );
      glow.add(
        new THREE.CylinderGeometry(0.145, 0.145, 0.071, 8)
          .rotateX(Math.PI / 2)
          .translate(x, y, side * 1.174),
        0xffad43,
      );
    }
    wall.box(gilt, [4.62, 1.502, 0.305], [0, beam + 0.239, side * 1.295]);
    wall.box(blue, [4.401, 1.297, 0.145], [0, beam + 0.239, side * 1.408]);
    for (let k = -1; k <= 1; k++) {
      const x = k * 1.324;
      const y = beam + 0.239;
      for (let j = 0; j < 8; j++) {
        const a = (j * Math.PI) / 4;
        wall.add(
          new THREE.BoxGeometry(0.178, 0.323, 0.119)
            .rotateZ(a)
            .translate(x - 0.36 * Math.sin(a), y + 0.36 * Math.cos(a), side * 1.516),
          gilt,
        );
      }
      glow.add(
        new THREE.CylinderGeometry(0.167, 0.167, 0.141, 16)
          .rotateX(Math.PI / 2)
          .translate(x, y, side * 1.527),
        0xffcf70,
      );
    }
  }
  brackets(wall, 8, beam + 1.227, 2.46);
  roof(wall, 10.294, 2.785, beam + 1.909, 1.368);
  wall.box(blue, [10.195, 1.37, 2.171], [0, beam + 3.07, 0]);
  brackets(wall, 5, beam + 3.769, 1.966);
  roof(wall, 6.756, 2.246, beam + 4.45, 1.244);
  wall.add(new THREE.SphereGeometry(0.37, 12, 6).translate(0, beam + 6.195, 0), gilt);
}
