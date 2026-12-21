import { Vector3, type DirectionalLight, type DepthTexture } from 'three';
import { max, mix, smoothstep, texture, vec2, type vec3 } from 'three/tsl';

const size = 2048;
type ShadowSample = { depthTexture: DepthTexture; shadowCoord: ReturnType<typeof vec3> };
// A fixed pattern in light space avoids re-randomising penumbrae as the
// camera moves. Each comparison also gets hardware bilinear filtering.
function filter({ depthTexture, shadowCoord: p }: ShadowSample) {
  const tap = (x: number, y: number) =>
    texture(depthTexture, p.xy.add(vec2(x / size, y / size))).compare(p.z);
  const light = tap(0.431, 1.13)
    .add(tap(-1.13, 0.431))
    .add(tap(1.13, -0.431))
    .add(tap(-0.431, -1.13))
    .add(tap(0, 0).mul(2))
    .div(6);
  const edge = p.sub(0.5).abs();
  return mix(light, 1, smoothstep(0.365, 0.499, max(max(edge.x, edge.y), edge.z)));
}

export function configureShadow(sun: DirectionalLight, useNodes: boolean) {
  const { shadow } = sun;
  shadow.mapSize.set(size, size);
  const cam = shadow.camera;
  cam.left = cam.bottom = -48;
  cam.right = cam.top = 48;
  cam.near = 10;
  cam.far = 200;
  cam.updateProjectionMatrix();
  shadow.bias = -0.00021;
  shadow.normalBias = 0.022;
  if (useNodes) Object.assign(shadow, { filterNode: filter });
}

// Translate the orthographic view in whole texels on both light-space
// axes. Keep the angle unchanged and the centre within half a texel.
export class SunShadow {
  private readonly right = new Vector3();
  private readonly up = new Vector3();
  private readonly offset = new Vector3();

  follow(sun: DirectionalLight, light: Vector3, x: number, y: number, z: number) {
    const { camera, mapSize } = sun.shadow;
    const texel = (camera.right - camera.left) / mapSize.width;
    const delta = this.offset.set(light.x, Math.max(10, light.y), light.z);
    const right = this.right.set(delta.z, 0, -delta.x);
    if (right.lengthSq() < 1e-9) right.set(1, 0, 0);
    else right.normalize();
    const up = this.up.crossVectors(delta, right).normalize();
    const focus = sun.target.position.set(x, y, z);
    const a = focus.dot(right),
      b = focus.dot(up);
    focus
      .addScaledVector(right, Math.round(a / texel) * texel - a)
      .addScaledVector(up, Math.round(b / texel) * texel - b);
    sun.position.copy(focus).add(delta);
  }
}
