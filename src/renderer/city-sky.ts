import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  dot,
  float,
  max,
  mix,
  pmremTexture,
  positionLocal,
  smoothstep,
  texture,
  uniform,
  uv,
  vec2,
} from 'three/tsl';
import type { TimeOfDay } from '../shared/phase2-types';
import type { ActiveRenderer } from './create-renderer';

const palettes = {
  morning_rush: {
    zenith: 0x599cc7,
    cloud: 0xffddba,
    tint: 0xffe4cc,
    intensity: 0.228,
    sun: 0xffc368,
  },
  midday: { zenith: 0x377dc4, cloud: 0xfffdf6, tint: 0xd8eeff, intensity: 0.221, sun: 0xfff8c7 },
  evening_rush: {
    zenith: 0x46599d,
    cloud: 0xffb282,
    tint: 0xffd6b8,
    intensity: 0.205,
    sun: 0xff9534,
  },
  late_night: {
    zenith: 0x071331,
    cloud: 0x263656,
    tint: 0x98bcff,
    intensity: 0.071,
    sun: 0x94b4ec,
  },
} as const;

function noise(x: number, y: number) {
  const a = Math.imul(x, 149791) ^ Math.imul(y, 1238711);
  const b = Math.imul(a ^ (a >>> 15), 1610244037);
  return ((b ^ (b >>> 17)) >>> 0) / 4294967296;
}

function sample(u: number, v: number, period: number) {
  const x = u * period,
    y = v * period;
  const ix = Math.floor(x),
    iy = Math.floor(y),
    x1 = (ix + 1) % period;
  const sx = (x - ix) ** 2 * (3 - 2 * (x - ix)),
    sy = (y - iy) ** 2 * (3 - 2 * (y - iy));
  const low = noise(ix, iy) * (1 - sx) + noise(x1, iy) * sx;
  const high = noise(ix, iy + 1) * (1 - sx) + noise(x1, iy + 1) * sx;
  return low + (high - low) * sy;
}

// A narrow, seamless strip covers the visible sky above the horizon. Keep
// the high frequency work out of the fragment program on integrated GPUs.
function cloudStrip() {
  const w = 1024,
    h = 128;
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = x / w,
        v = (y / h) * 0.37;
      const n =
        sample(u, v, 12) * 0.48 +
        sample(u, v, 24) * 0.22 +
        sample(u, v, 48) * 0.155 +
        sample(u, v, 96) * 0.088 +
        sample(u, v, 192) * 0.057;
      const i = (y * w + x) * 4;
      data[i] = Math.min(255, Math.max(0, (n - 0.418) * 1050));
      data[i + 1] = noise(x, y) > 0.9983 ? 225 : 0;
      data[i + 3] = 255;
    }
  const strip = new THREE.DataTexture(data, w, h);
  strip.wrapS = THREE.RepeatWrapping;
  strip.magFilter = strip.minFilter = THREE.LinearFilter;
  strip.needsUpdate = true;
  return strip;
}

/** High dynamic range, linear half floats. A skyline breaks up the reflection
 * at grazing angles. Convolve once before play, then grade the radiance rather
 * than rebuilding PMREM or a cube camera on every time change. */
export function cityProbe(forest = false) {
  const w = 256,
    h = 128;
  const data = new Uint16Array(w * h * 4);
  const half = THREE.DataUtils.toHalfFloat;
  for (let x = 0; x < w; x++) {
    const block = Math.floor(x / 9);
    const roof = forest
      ? 0.545 +
        0.16 * sample(x / w, 0.15, 12) +
        0.049 * sample(x / w, 0.48, 48) +
        0.05 * noise(x, 7)
      : 0.542 + noise(block, 2) * 0.184;
    for (let y = 0; y < h; y++) {
      const v = y / h;
      const i = (y * w + x) * 4;
      const lamp = !forest && y > 62 && y < 82 && x % 8 === 0 && noise(x, y) > 0.615;
      if (forest) {
        const cloud = sample(x / w, v * 0.61, 16);
        const light =
          v >= roof
            ? 1.2 + 3.5 * cloud + 1.92 * Math.exp(-((v - 0.645) ** 2) * 98)
            : v < 0.48
              ? 0.078
              : 0.021 + 0.17 * noise(x, y);
        const leaf = v >= 0.48 && v < roof;
        data[i] = half(light * (leaf ? 0.51 : 0.79));
        data[i + 1] = half(light * (leaf ? 1 : 0.92));
        data[i + 2] = half(light * (leaf ? 0.58 : 1));
        data[i + 3] = half(1);
        continue;
      }
      const sky = v >= roof || (noise(block, 4) > 0.77 && v > 0.51);
      const bounce = sky
        ? 1.112 + 1.1 * noise(block, 9) + 2.88 * Math.exp(-((v - 0.626) ** 2) * 99)
        : v < 0.476
          ? 0.065
          : lamp
            ? 5.1
            : x % 9 === 1
              ? 0.62
              : 0.06 + noise(block, 7) * 0.27;
      data[i] = half(bounce * (sky ? 0.73 : 1));
      data[i + 1] = half(bounce * (sky ? 0.9 : lamp ? 0.716 : 0.959));
      data[i + 2] = half(bounce * (lamp && !sky ? 0.354 : 1));
      data[i + 3] = half(1);
    }
  }
  const probe = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  probe.colorSpace = THREE.LinearSRGBColorSpace;
  probe.mapping = THREE.EquirectangularReflectionMapping;
  probe.needsUpdate = true;
  return probe;
}

export class CitySky {
  private readonly zenith = uniform(new THREE.Color());
  private readonly horizon = uniform(new THREE.Color());
  private readonly cloud = uniform(new THREE.Color());
  private readonly tint = uniform(new THREE.Color());
  private readonly light = uniform(new THREE.Color());
  private readonly direction = uniform(new THREE.Vector3());
  private readonly night = uniform(0);
  private readonly target = new THREE.Color();
  private readonly strip = cloudStrip();
  private readonly environment;
  private readonly dome;
  constructor(
    private readonly scene: THREE.Scene,
    renderer: ActiveRenderer,
    forest = false,
  ) {
    const input = cityProbe(forest);
    this.environment = renderer.filterEnvironment(input);
    input.dispose();
    scene.environment = this.environment.texture;
    scene.environmentNode = pmremTexture(this.environment.texture).mul(this.tint);
    const sky = new MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
    const dir = positionLocal.normalize();
    const altitude = max(0, dir.y);
    const height = float(1).sub(altitude.mul(-4.95).exp());
    const base = mix(this.horizon, this.zenith, height);
    const mask = texture(this.strip, vec2(uv().x, altitude.mul(1.51)));
    const layer = mask.r
      .mul(smoothstep(0.012, 0.163, altitude))
      .mul(float(1).sub(smoothstep(0.48, 0.651, altitude)));
    const cosine = max(0, dot(dir, this.direction));
    const halo = cosine.pow(12).mul(0.34).add(cosine.pow(175).mul(0.68));
    const sun = smoothstep(0.99979, 0.99989, cosine).mul(7);
    const stars = mask.g
      .pow(5)
      .mul(0.448)
      .mul(this.night)
      .mul(smoothstep(0.03, 0.14, altitude));
    sky.colorNode = mix(base, this.cloud, layer.mul(0.71))
      .add(this.light.mul(halo.add(sun)).mul(float(1).sub(layer.mul(0.562))))
      .add(stars);
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(840, 48, 24), sky);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = 100;
    scene.add(this.dome);
  }

  update(
    stage: TimeOfDay,
    blend: number,
    horizon: THREE.Color,
    light: THREE.Vector3,
    camera: THREE.Camera,
  ) {
    const p = palettes[stage];
    this.zenith.value.lerp(this.target.setHex(p.zenith), blend);
    this.cloud.value.lerp(this.target.setHex(p.cloud), blend);
    this.light.value.lerp(this.target.setHex(p.sun), blend);
    this.horizon.value.copy(horizon);
    this.night.value += ((stage === 'late_night' ? 1 : 0) - this.night.value) * blend;
    this.direction.value.copy(light).normalize();
    this.dome.position.copy(camera.position);
    this.tint.value.lerp(this.target.setHex(p.tint), blend);
    this.scene.environmentIntensity += (p.intensity - this.scene.environmentIntensity) * blend;
  }
  dispose() {
    this.scene.environment = null;
    this.scene.environmentNode = null;
    this.environment.dispose();
    this.strip.dispose();
    this.dome.geometry.dispose();
    this.dome.material.dispose();
  }
}
