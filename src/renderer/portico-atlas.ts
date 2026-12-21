import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { texture, vec3 } from 'three/tsl';
import { SeededRng } from '../shared/math';
import type { Disposable } from './mesh-batch';
import type { Night } from './shop-glass';
import { createCanvas } from './textures';

export const panels = {
  ashlar: [0, 0, 512, 288],
  entry: [512, 0, 512, 288],
  station: [0, 288, 1024, 128],
  museum: [0, 416, 1024, 128],
  emblem: [0, 544, 384, 384],
  glass: [1024, 0, 304, 704],
  lattice: [1328, 0, 304, 704],
  banner: [1632, 0, 208, 640],
  forecourt: [400, 732, 1472, 282],
} as const;
type Ink = CanvasRenderingContext2D;

function paint(c: Ink, color: string, x: number, y: number, w: number, h: number) {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
}
function shine(c: Ink, strength: number, x: number, y: number, w: number, h: number) {
  c.globalCompositeOperation = 'destination-out';
  paint(c, 'rgba(0,0,0,' + strength + ')', x, y, w, h);
  c.globalCompositeOperation = 'source-over';
}

function stone(c: Ink) {
  const rng = new SeededRng(1223);
  paint(c, '#827a6c', 0, 0, 512, 288);
  for (let j = 0; j < 6; j++)
    for (let k = -1; k < 4; k++) {
      const x = k * 128 + (j % 2) * 64,
        y = j * 48;
      const tone = rng.range(210, 246);
      paint(c, 'rgb(' + tone + ',' + tone + ',' + (tone - 2) + ')', x + 1.3, y + 1.5, 126.7, 46.5);
      paint(c, '#ffffff8e', x + 1.7, y + 1.7, 126.2, 2.1);
      paint(c, '#553e2632', x + 1, y + 46, 126, 2);
    }
  for (let j = 0; j < 18743; j++)
    paint(
      c,
      j % 2 ? '#32211022' : '#ffffef90',
      rng.next() * 512,
      rng.next() * 288,
      rng.range(0.4, 2.3),
      rng.range(0.4, 1.3),
    );
  const g = c.createLinearGradient(0, 0, 0, 288);
  g.addColorStop(0, '#170f0cc6');
  g.addColorStop(0.11, '#24161614');
  g.addColorStop(0.47, '#0000');
  g.addColorStop(0.81, '#0000');
  g.addColorStop(1, '#241816c9');
  c.fillStyle = g;
  c.fillRect(0, 0, 512, 288);
  shine(c, 0.029, 0, 0, 512, 288);
}

function entrance(c: Ink) {
  paint(c, '#251f1e', 0, 0, 512, 288);
  for (let i = 0; i < 4; i++) {
    const x = 14 + 122 * i;
    paint(c, '#836340', x, 19, 114, 259);
    paint(c, '#342f2b', x + 4, 22, 106, 249);
    paint(c, '#a18552', x + 8, 29, 98, 34);
    for (let j = 0; j < 3; j++) {
      paint(c, '#203445', x + 12 + j * 31, 33, 28, 27);
      shine(c, 0.65, x + 12 + j * 31, 33, 28, 27);
    }
    paint(c, '#896745', x + 10, 73, 94, 141);
    const g = c.createLinearGradient(0, 74, 0, 211);
    g.addColorStop(0, '#203244');
    g.addColorStop(0.32, '#596d78');
    g.addColorStop(0.52, '#34505e');
    g.addColorStop(1, '#182431');
    c.fillStyle = g;
    c.fillRect(x + 14, 77, 86, 133);
    paint(c, '#c8d5dc3b', x + 19, 79, 17, 129);
    for (let j = 0; j < 4; j++) paint(c, '#2b211f', x + 53, 76 + j * 33, 3, 34);
    paint(c, '#c5a66a', x + 9, 217, 96, 6);
    paint(c, '#85603d', x + 11, 227, 92, 36);
    paint(c, '#4b3a2b', x + 14, 230, 86, 30);
    const handle = x + (i % 2 ? 10 : 98);
    paint(c, '#f0c87e', handle, 142, 5, 50);
    shine(c, 0.15 + (i % 2) * 0.068, x + 15, 78, 84, 130);
  }
  paint(c, '#e0c693', 0, 13, 512, 3);
  paint(c, '#ad9870', 0, 275, 512, 5);
  for (const x of [0, 498]) {
    paint(c, '#a99374', x, 0, 14, 277);
    paint(c, '#dfc79a', x + 2, 18, 9, 226);
    paint(c, '#bea479', x, 248, 14, 26);
  }
}

function forecourt(c: Ink) {
  const rng = new SeededRng(1907);
  paint(c, '#595553', 0, 0, 1472, 282);
  for (let j = 0; j < 10; j++)
    for (let k = -1; k < 32; k++) {
      const x = k * 46 + (j % 2) * 23;
      const y = j * 29;
      const v = Math.round(rng.range(138, 170));
      paint(c, 'rgb(' + (v + 8) + ',' + v + ',' + (v - 14) + ')', x, y, 44.8, 27.9);
      paint(c, '#fff8e934', x, y, 44.7, 1.2);
    }
  for (const [offset, w, color] of [
    [9, 14, '#514c49'],
    [9, 3, '#c0955b'],
    [24, 5, '#5a4e40'],
  ] as const) {
    c.strokeStyle = color;
    c.lineWidth = w;
    c.strokeRect(offset, -40, 1472 - offset * 2, 322 - offset);
  }
  for (const x of [69, 1283]) {
    paint(c, '#514940', x, 112, 120, 30);
    for (let j = 0; j < 16; j++) paint(c, '#26272a', x + 6 + j * 7, 115, 4, 23);
  }
  c.save();
  c.translate(736, 158);
  c.scale(1.16, 1);
  for (const [r, color] of [
    [88, '#534941'],
    [82, '#c4a069'],
    [77, '#384640'],
  ] as const) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.fill();
  }
  for (let i = 0; i < 8; i++) {
    c.rotate(Math.PI / 4);
    c.fillStyle = i % 2 ? '#e0c081' : '#ac8754';
    c.beginPath();
    c.moveTo(0, i % 2 ? -74 : -53);
    c.lineTo(14, -10);
    c.lineTo(0, 0);
    c.lineTo(-14, -10);
    c.fill();
  }
  c.restore();
  const shade = c.createLinearGradient(0, 0, 0, 55);
  shade.addColorStop(0, '#21150dd6');
  shade.addColorStop(0.45, '#21150d44');
  shade.addColorStop(1, '#21150d00');
  c.fillStyle = shade;
  c.fillRect(0, 0, 1472, 55);
  c.globalCompositeOperation = 'destination-out';
  for (const i of [-3, -1, 1, 3]) {
    const x = 736 + (i * 1472) / 12;
    const g = c.createRadialGradient(x, 59, 7, x, 59, 206);
    g.addColorStop(0, '#0008');
    g.addColorStop(0.45, '#0003');
    g.addColorStop(1, '#0000');
    c.fillStyle = g;
    c.fillRect(x - 206, 0, 412, 266);
  }
}

function windowGrid(c: Ink, tall: boolean) {
  paint(c, tall ? '#353237' : '#514136', 0, 0, 304, 704);
  const sky = c.createLinearGradient(109, 0, 174, 665);
  sky.addColorStop(0, '#122032');
  sky.addColorStop(0.28, tall ? '#4b647d' : '#304151');
  sky.addColorStop(0.62, tall ? '#738893' : '#465264');
  sky.addColorStop(0.69, '#293748');
  sky.addColorStop(1, '#131923');
  const cols = tall ? 5 : 3,
    rows = tall ? 13 : 6,
    dx = 272 / cols,
    dy = 664 / rows;
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      const x = i * dx + 18,
        y = j * dy + 22;
      paint(c, '#9d8060', x - 3, y - 3, dx - 1, dy - 2);
      c.fillStyle = sky;
      c.fillRect(x, y, dx - 6, dy - 6);
      if (i === 0 || i === cols - 1) paint(c, '#09132155', x, y, dx - 6, dy - 6);
      paint(c, '#b8b9ad3a', x + 3, y + 3, dx - 12, dy * 0.32);
      paint(c, '#03030756', x, y, dx - 6, 6);
      shine(
        c,
        (i === 0 || i === cols - 1 ? 0.6 : 1) *
          (tall ? 0.14 + ((j * 3 + i) % 7) * 0.061 : 0.056 + 0.08 * (j % 3)),
        x + 1,
        y + 1,
        dx - 8,
        dy - 8,
      );
    }
  for (let j = 1; j < 3; j++) paint(c, '#272124', 0, j * 220, 304, 12);
}

function emblem(c: Ink) {
  c.translate(192, 192);
  for (const [r, color] of [
    [202, '#3e3733'],
    [185, '#ae8c5c'],
    [168, '#233746'],
    [151, '#d8ad6b'],
    [146, '#1b3544'],
  ] as const) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.fill();
  }
  for (let i = 0; i < 32; i++) {
    c.rotate(Math.PI / 16);
    paint(c, '#e5bc7b', -4, -182, 8, 8);
  }
  c.fillStyle = '#ffd397';
  c.font = 'bold 170px Georgia, serif';
  c.textAlign = 'center';
  c.fillText('30', 0, 45);
  for (let i = 0; i < 3; i++) paint(c, '#d0a662', -71 + i * 12, 67 + i * 13, 142 - i * 24, 6);
  shine(c, 0.18, -180, -180, 360, 360);
}

function pennant(c: Ink) {
  paint(c, '#8e2720', 0, 0, 208, 640);
  for (const [y, color] of [
    [104, '#fbc356'],
    [283, '#237471'],
    [432, '#162738'],
  ] as const) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(y % 2 ? 0 : 208, y, 172, 0, Math.PI * 2);
    c.fill();
  }
  for (let i = 0; i < 11; i++) paint(c, '#ffe9af', i * 18 + 12, 154 + i * 7, 3.4, 152);
  c.font = 'bold 82px Georgia, serif';
  c.fillStyle = '#faefcc';
  c.textAlign = 'center';
  c.fillText('ART', 104, 546, 179);
  paint(c, '#e7bd73', 19, 575, 170, 6);
  shine(c, 0.12, 0, 0, 208, 640);
}

// Shared by the two halls. Alpha stores the warm light that reaches the
// stone and the window panes, independently of the sun and sky colour.
export function porticoMaterial(night: Night, resources: Disposable[]) {
  const { canvas, ctx: c } = createCanvas(2048);
  canvas.height = 1024;
  paint(c, 'white', 0, 0, 2048, 1024);
  for (const [name, [x, y, w, h]] of Object.entries(panels)) {
    c.save();
    c.translate(x, y);
    c.beginPath();
    c.rect(0, 0, w, h);
    c.clip();
    if (name === 'ashlar') stone(c);
    else if (name === 'entry') entrance(c);
    else if (name === 'forecourt') forecourt(c);
    else if (name === 'glass' || name === 'lattice') windowGrid(c, name === 'glass');
    else if (name === 'banner') pennant(c);
    else if (name === 'emblem') emblem(c);
    else {
      const station = name === 'station';
      const title = station ? '30TH STREET STATION' : 'PHILADELPHIA MUSEUM OF ART';
      paint(c, station ? '#1c3741' : '#452f25', 0, 0, w, h);
      for (const y of [8, 116]) paint(c, '#bc9253', 8, y, 1008, 4);
      c.textAlign = 'center';
      c.font = 'bold ' + (station ? 80 : 59) + 'px Georgia, serif';
      c.fillStyle = '#f6d799';
      c.fillText(title, 512, station ? 91 : 84, 955);
      c.globalCompositeOperation = 'destination-out';
      c.fillStyle = '#000b';
      c.fillText(title, 512, station ? 91 : 84, 955);
    }
    c.restore();
  }
  // Each shaft alternates between the recessed and exposed stone strips.
  // Light falls off along its height, including in the narrow flutes.
  paint(c, '#b9b6b1', 1920, 0, 60, 1024);
  for (let k = 0; k < 256; k++) {
    const light = 0.032 + 0.25 * (1 - k / 256) ** 2;
    shine(c, light * 0.58, 1920, k * 4, 60, 4);
    shine(c, light, 1980, k * 4, 68, 4);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const settings = { map, vertexColors: true, roughness: 0.759 };
  const mat = night
    ? new MeshStandardNodeMaterial(settings)
    : new THREE.MeshStandardMaterial(settings);
  if (night && mat instanceof MeshStandardNodeMaterial)
    mat.emissiveNode = vec3(0.65, 0.316, 0.107).mul(texture(map).a.oneMinus()).mul(night);
  resources.push(map, mat);
  return mat;
}
