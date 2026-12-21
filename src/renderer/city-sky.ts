import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  atan,
  cameraPosition,
  positionWorld,
  positionView,
  reference,
  fog,
  reflectVector,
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
    zenith: new THREE.Color(0x599cc7),
    cloud: new THREE.Color(0xffddba),
    tint: new THREE.Color(0xffe4cc),
    intensity: 0.228,
    sun: new THREE.Color(0xffc368),
  },
  midday: {
    zenith: new THREE.Color(0x0e5da4),
    cloud: new THREE.Color(0xfffdf6),
    tint: new THREE.Color(0xd8eeff),
    intensity: 0.249,
    sun: new THREE.Color(0xfff8c7),
  },
  evening_rush: {
    zenith: new THREE.Color(0x344888),
    cloud: new THREE.Color(0xffb278),
    tint: new THREE.Color(0xffd6b8),
    intensity: 0.205,
    sun: new THREE.Color(0xff9534),
  },
  late_night: {
    zenith: new THREE.Color(0x061129),
    cloud: new THREE.Color(0x233358),
    tint: new THREE.Color(0x98bcff),
    intensity: 0.094,
    sun: new THREE.Color(0x94b4ec),
  },
} as const;

function noise(x: number, y: number) {
  const a = Math.imul(x, 149791) ^ Math.imul(y, 1238711);
  const b = Math.imul(a ^ (a >>> 15), 1610244037);
  return ((b ^ (b >>> 17)) >>> 0) / 4294967296;
}

function sample(u: number, v: number, period: number) {
  const x = (u - Math.floor(u)) * period,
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

// Pack cloud opacity, light reaching the underside, cirrus and stars once.
// The curved vertical coordinate compresses more detail near the horizon.
// Keeping the source pixels lets a change of course reuse the same weather.
const w = 2048,
  h = 320;
let clouds: Uint8Array<ArrayBuffer> | undefined;
function cloudField() {
  const data = new Uint8Array(w * h * 4);
  const density = new Float32Array(w * h);
  const saturate = (t: number) => Math.max(0, Math.min(1, t));
  for (let j = 0; j < h; j++) {
    const y = (j + 0.5) / h;
    const height = Math.log1p(5 * y) * 0.218;
    for (let i = 0; i < w; i++) {
      const u = i / w;
      const bend = sample(u, height, 12) - 0.5;
      const x = u + 1 + 0.018 * bend + 0.006 * sample(u, height, 38);
      const v = height + 0.035 * sample(u + 0.13, height, 9) + 0.009 * sample(u, height, 49);
      // Big rounded heads and a turbulent, eroded edge in the lower layer.
      const top =
        sample(x, v, 7) * 0.39 +
        sample(x, v, 19) * 0.255 +
        sample(x, v, 42) * 0.16 +
        sample(x, v, 97) * 0.094 +
        sample(x, v, 191) * 0.056 +
        sample(x, v, 361) * 0.03 +
        sample(x, v, 761) * 0.015;
      const thin =
        sample(x, v * 1.55, 165) * 0.5 + sample(x, v, 384) * 0.32 + sample(x, v, 703) * 0.18;
      const t = saturate((top * 0.895 + thin * 0.105 - 0.498) * 7.31);
      const d = t * t * (3 - 2 * t);
      const high = height * 1.8 + bend * 0.061;
      const wisp =
        sample(u, high, 13) * 0.49 +
        sample(u, high * 1.65, 28) * 0.27 +
        sample(u, high * 2.74, 44) * 0.175 +
        sample(u, high * 3.4, 76) * 0.065;
      const k = j * w + i;
      density[k] = d;
      data[k * 4] = Math.round(255 * d);
      data[k * 4 + 2] = Math.round(255 * saturate((wisp - 0.384) * 2.42));
      const star = noise(i, j);
      data[k * 4 + 3] = star > 0.99936 ? Math.round((star - 0.99936) * 398437) : 0;
    }
  }
  // Short and long paths through the density above each texel. Wispy
  // edges stay bright while the thick parts occlude the upper sky.
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = y * w + x;
      const above = (i: number, j: number) =>
        density[Math.min(h - 1, y + j) * w + ((x + i + w) % w)]!;
      const depth =
        density[k]! * 0.17 +
        above(0, 3) * 0.23 +
        above(-2, 9) * 0.19 +
        above(3, 15) * 0.15 +
        above(7, 25) * 0.13 +
        above(-4, 39) * 0.13;
      const light = saturate(1.26 - 1.06 * depth + 0.24 * (density[k]! - above(-1, 5)));
      data[k * 4 + 1] = Math.round(255 * light);
    }
  return data;
}

function cloudStrip() {
  clouds ??= cloudField();
  const strip = new THREE.DataTexture(clouds, w, h);
  strip.wrapS = THREE.RepeatWrapping;
  strip.magFilter = THREE.LinearFilter;
  strip.minFilter = THREE.LinearMipmapLinearFilter;
  strip.generateMipmaps = true;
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
    if (forest && scene.fog instanceof THREE.Fog) {
      // Match the haze on high ridges to the sky behind them. A single
      // flat fog colour made a steep wooded valley look like a blue wall.
      const near = reference('near', 'float', scene.fog);
      const far = reference('far', 'float', scene.fog).add(this.night.mul(195));
      const depth = positionView.z.negate();
      const elevation = positionWorld.sub(cameraPosition).normalize().y.max(0);
      const high = elevation.mul(-4.83).exp();
      const mist = mix(this.zenith, this.horizon, high);
      const haze = smoothstep(near, far, depth);
      const veil = haze.mul(mix(1, high.mul(0.48).add(0.52), haze.oneMinus()));
      scene.fogNode = fog(mist, veil);
    }
    const sky = new MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
    const dir = positionLocal.normalize();
    const altitude = max(0, dir.y);
    const height = float(1).sub(altitude.mul(-4.83).exp());
    const base = mix(this.horizon, this.zenith, height);
    const mask = texture(this.strip, vec2(uv().x, altitude.mul(1.21)));
    const cosine = max(0, dot(dir, this.direction));
    const haze = smoothstep(0.009, 0.125, altitude);
    const layer = mask.r.mul(haze).mul(smoothstep(0.54, 0.812, altitude).oneMinus());
    const dusk = smoothstep(0.19, 0.64, this.direction.y).oneMinus();
    const ice = mask.b.pow(2).mul(0.15).mul(haze);
    const aerial = mix(base, this.cloud, ice.mul(smoothstep(0.6, 0.815, altitude).oneMinus()));
    const halo = cosine
      .pow(8)
      .mul(0.188)
      .add(cosine.pow(86).mul(0.39))
      .add(cosine.pow(1260).mul(0.87));
    const sun = smoothstep(0.999875, 0.99995, cosine).mul(9.1);
    const stars = mask.a.pow(2).mul(1.57).mul(this.night).mul(haze);
    const shade = mix(this.zenith.mul(0.46), this.cloud.mul(0.383), 0.41);
    const bright = this.cloud.mul(mask.g.mul(0.64).add(0.92));
    const rim = layer.mul(layer.oneMinus()).mul(cosine.pow(4)).mul(1.37).mul(mask.g);
    const water = mix(shade, bright, mask.g.mul(0.9).add(0.1)).mul(dusk.mul(-0.24).add(1));
    const diffuse = mix(aerial, water, layer.mul(0.94));
    const transmission = layer.mul(-0.79).add(1);
    sky.colorNode = diffuse
      .add(this.light.mul(halo.add(sun).mul(transmission).add(rim)))
      .add(stars.mul(layer.oneMinus()));
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(840, 48, 24), sky);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = 100;
    scene.add(this.dome);
  }

  // The player receives the local silhouette separately, so give its
  // diffuse lobe only the sky bounce without a second, fixed tree line.
  get ambient() {
    return this.tint.mul(0.63);
  }

  // Sample the same altitude and azimuth as the skydome, filtered to
  // clear-coat roughness. Suppress the disc already supplied by the sun.
  reflectedLight() {
    const r = reflectVector;
    const azimuth = atan(r.z, r.x.negate()).div(2 * Math.PI);
    const altitude = max(0, r.y);
    const mask = texture(this.strip, vec2(azimuth, altitude.mul(1.21))).level(float(2.4));
    const base = mix(this.zenith, this.horizon, altitude.mul(-4.83).exp());
    const layer = mask.r
      .mul(smoothstep(0.025, 0.116, altitude))
      .mul(smoothstep(0.56, 0.81, altitude).oneMinus());
    const cloud = this.cloud.mul(mask.g.mul(0.85).add(0.29));
    return mix(base, cloud, layer)
      .mul(this.night.mul(3.6).add(1))
      .add(this.light.mul(max(0, dot(r, this.direction)).pow(58)).mul(0.37));
  }

  update(
    stage: TimeOfDay,
    blend: number,
    horizon: THREE.Color,
    light: THREE.Vector3,
    camera: THREE.Camera,
  ) {
    const p = palettes[stage];
    this.zenith.value.lerp(p.zenith, blend);
    this.cloud.value.lerp(p.cloud, blend);
    this.light.value.lerp(p.sun, blend);
    this.horizon.value.copy(horizon);
    this.night.value += ((stage === 'late_night' ? 1 : 0) - this.night.value) * blend;
    this.direction.value.copy(light).normalize();
    this.dome.position.copy(camera.position);
    this.tint.value.lerp(p.tint, blend);
    this.scene.environmentIntensity += (p.intensity - this.scene.environmentIntensity) * blend;
  }
  dispose() {
    this.scene.fogNode = null;
    this.scene.environment = null;
    this.scene.environmentNode = null;
    this.environment.dispose();
    this.strip.dispose();
    this.dome.geometry.dispose();
    this.dome.material.dispose();
  }
}
