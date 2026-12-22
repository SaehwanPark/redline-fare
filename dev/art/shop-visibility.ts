import { checkStreetDepth } from './street-depth';
import * as THREE from 'three';
import { WebGPURenderer } from 'three/webgpu';
import { PHILLY_GRAPH, PHILLY_WORLD_LAYOUT } from '../../src/data/philly-city';
import { designBlocks, shopBays } from '../../src/renderer/block-design';
import { RendererController } from '../../src/renderer/renderer-controller';

const protectedNames = ['landmarks', 'street', 'lights', 'guide', 'stop', 'cityHall'] as const;
const firstShop = protectedNames.length + 1;

function fronts() {
  return designBlocks(PHILLY_GRAPH).flatMap((b) =>
    [0, 1, 2, 3].flatMap((side) =>
      shopBays(b, side, 16).map((shop, index) => ({
        row: b.id + '/' + side,
        index,
        district: b.district,
        label: shop.sign,
        awning: shop.awning,
        profile: (shop as { profile?: string }).profile ?? (shop.awning ? 'sloped' : 'flat'),
      })),
    ),
  );
}

function ink(id: number) {
  // One centre sample per pixel, no ACES, MSAA or sRGB rounding between IDs.
  return new THREE.Color(((id & 127) << 17) | ((id >> 7) << 9) | 255);
}

function panelIds(source: THREE.BufferGeometry, shops: ReturnType<typeof fronts>) {
  const geometry = source.clone();
  const count = geometry.getAttribute('position').count;
  const color = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
  let i = 0;
  for (const [id, shop] of shops.entries()) {
    const rgb = ink(id + firstShop);
    // 1.28 shares two extra vertices with the canopy. Later fasciae
    // occupy one quad each and their shelters use a separate mesh.
    const length = count === shops.length * 4 || !shop.awning ? 4 : 6;
    for (let j = 0; j < length; j++) color.setXYZ(i++, rgb.r, rgb.g, rgb.b);
  }
  if (i !== count) throw Error('Unexpected shape of shop atlas');
  geometry.setAttribute('color', color);
  return geometry;
}

function repeated(shops: ReturnType<typeof fronts>, counts: Uint32Array) {
  const visible = shops.flatMap((s, i) => {
    const area = counts[i + firstShop]!;
    return area >= 8 ? [{ ...s, area }] : [];
  });
  function longest(key: 'label' | 'profile') {
    let run = 0,
      peak = 0,
      pairs = 0;
    for (const [i, s] of visible.entries()) {
      const prev = visible[i - 1];
      if (prev?.row === s.row && prev.index + 1 === s.index && prev[key] === s[key]) {
        run++;
        pairs++;
      } else run = 1;
      peak = Math.max(peak, run);
    }
    return { peak, pairs };
  }
  return { label: longest('label'), profile: longest('profile'), visible };
}

// Render the actual frozen geometry using the same backend, transforms,
// instance buffers, draw ranges and camera. Isolate each landmark/guide
// class to distinguish "outside frame" from "behind another solid".
async function measure(controller: RendererController) {
  const city = controller['cityOverlays']!;
  const source = controller['renderer'];
  const camera = controller['cameraRig'].camera;
  const width = source.domElement.width,
    height = source.domElement.height;
  const renderer = new WebGPURenderer({
    antialias: false,
    forceWebGL: source.backendName.includes('WebGL2'),
  });
  renderer.setSize(width, height);
  await renderer.init();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0);
  const shops = fronts();
  const signals = city['signals'];
  const targets = new Map<THREE.Object3D, number>();
  city['builtLandmarks']!.group.traverse((o) => targets.set(o, 1));
  targets.set(signals['names']!['mesh'], 2);
  targets.set(signals['lights'], 3);
  targets.set(city['chevronMesh'], 4);
  targets.set(city['curb']['sign'], 5);
  const hall = PHILLY_WORLD_LAYOUT.landmarks!.findIndex((l) => l.kind === 'city_hall');
  city['builtLandmarks']!.group.children[hall]!.traverse((o) => targets.set(o, 6));
  const groups: number[] = [];
  const materials = new Map<number, THREE.MeshBasicMaterial>();
  let panels = 0;
  controller['built'].scene.traverseVisible((o) => {
    if (!(o instanceof THREE.Mesh || o instanceof THREE.Sprite)) return;
    const src = o.material;
    if (Array.isArray(src)) throw Error('Multi-material in city');
    const atlas =
      o.name === 'storefront signs' ||
      (src instanceof THREE.MeshBasicMaterial &&
        src.map?.image instanceof HTMLCanvasElement &&
        src.map.image.width === 512 &&
        src.map.image.height === 1024 &&
        o instanceof THREE.Mesh &&
        o.geometry.getAttribute('position').count > 20000);
    const id = atlas ? -1 : (targets.get(o) ?? 0);
    if (!id && (!src.depthWrite || !src.visible)) return;
    if (atlas) panels++;
    const cutout = src.alphaTest > 0 && 'map' in src && (src.map || src.alphaMap);
    const key = cutout ? -100 - src.id : id * 10 + src.side;
    if (!materials.has(key))
      materials.set(
        key,
        new THREE.MeshBasicMaterial({
          color: id === -1 ? 0xffffff : id ? ink(id) : 0,
          vertexColors: atlas,
          side: src.side,
          map: cutout ? src.map : null,
          alphaMap: cutout ? src.alphaMap : null,
          alphaTest: cutout ? src.alphaTest : 0,
        }),
      );
    const material = materials.get(key)!;
    let copy;
    if (o instanceof THREE.Sprite) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ color: ink(id) }));
      sprite.center.copy(o.center);
      copy = sprite;
    } else if (o instanceof THREE.SkinnedMesh) {
      // Freeze the actual pose, including a raised arm or a turned head.
      const pose = o.geometry.clone();
      const position = pose.getAttribute('position'),
        point = new THREE.Vector3();
      for (let i = 0; i < position.count; i++) {
        o.getVertexPosition(i, point);
        position.setXYZ(i, point.x, point.y, point.z);
      }
      pose.computeBoundingSphere();
      copy = new THREE.Mesh(pose, material);
    } else if (o instanceof THREE.InstancedMesh) {
      if (!o.count) return;
      const instances = new THREE.InstancedMesh(o.geometry, material, o.count);
      instances.instanceMatrix = o.instanceMatrix;
      copy = instances;
    } else copy = new THREE.Mesh(atlas ? panelIds(o.geometry, shops) : o.geometry, material);
    copy.matrixAutoUpdate = false;
    copy.matrix.copy(o.matrixWorld);
    copy.frustumCulled = o.frustumCulled;
    groups.push(id);
    scene.add(copy);
  });
  if (panels !== 1) throw Error('Expected one shop atlas, found ' + panels);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const spans = protectedNames.map(() => [] as number[]);
  function pass(only?: number) {
    for (const [i, o] of scene.children.entries())
      o.visible = only === undefined || groups[i] === only;
    renderer.render(scene, camera);
    ctx.drawImage(renderer.domElement, 0, 0);
    const pixels = ctx.getImageData(0, 0, width, height).data;
    const counts = new Uint32Array(shops.length + firstShop);
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 2]! < 254) continue;
      const id = Math.round(pixels[i]! / 2) + 128 * Math.round(pixels[i + 1]! / 2);
      if (id < 1 || id >= counts.length) throw Error('Invalid mask ID ' + id);
      counts[id]!++;
      if (only === undefined && id < firstShop) {
        const runs = spans[id - 1]!;
        if (runs.at(-1) === i / 4) runs[runs.length - 1]!++;
        else runs.push(i / 4, i / 4 + 1);
      }
    }
    return counts;
  }
  try {
    const screen = pass();
    const coverage = Object.fromEntries(
      protectedNames.map((name, i) => {
        const projected = pass(i + 1)[i + 1]!,
          visible = screen[i + 1]!;
        if (visible > projected) throw Error(name + ' exceeds projection');
        return [name, { projected, visible, hidden: projected - visible }];
      }),
    );
    return {
      width,
      height,
      coverage,
      spans: Object.fromEntries(protectedNames.map((name, i) => [name, spans[i]])),
      ...repeated(shops, screen),
    };
  } finally {
    renderer.dispose();
  }
}

declare global {
  interface Window {
    shopVisibility: () => ReturnType<typeof measure>;
    streetDepth: (sweep: boolean) => ReturnType<typeof checkStreetDepth>;
  }
}
export function installShopProbe() {
  const render = RendererController.prototype.renderFrame;
  RendererController.prototype.renderFrame = function (...args) {
    window.shopVisibility = () => measure(this);
    window.streetDepth = (sweep) => checkStreetDepth(this, sweep);
    return render.apply(this, args);
  };
}
