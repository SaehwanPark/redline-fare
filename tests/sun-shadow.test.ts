import { expect, it } from 'vitest';
import { DirectionalLight, Vector3, type DataTexture } from 'three';
import { SunShadow, configureShadow } from '../src/renderer/sun-shadow';
import { dippedBeam } from '../src/renderer/light-pools';
import { TIME_STAGE_META } from '../src/shared/time-cycle';

it('translates the real orthographic shadow by integral texels over the four light stages', () => {
  const sun = new DirectionalLight(),
    follow = new SunShadow();
  configureShadow(sun, true);
  const focus = new Vector3(),
    surface = new Vector3(),
    start = new Vector3();
  const n = sun.shadow.mapSize.width;
  const texel = (sun.shadow.camera.right - sun.shadow.camera.left) / n;
  let drift = 0,
    focusError = 0,
    directionError = 0;
  for (const { lighting: stage } of Object.values(TIME_STAGE_META)) {
    const a = (stage.sunAzimuthDeg * Math.PI) / 180,
      b = (stage.sunElevationDeg * Math.PI) / 180;
    const light = new Vector3(
      Math.cos(b) * Math.sin(a),
      Math.sin(b),
      Math.cos(b) * Math.cos(a),
    ).multiplyScalar(85);
    for (let i = 0; i < 600; i++) {
      focus.set(-968.89 + i * 0.228, 224 - 0.077 * i, 2550 + 45 * Math.sin(i * 0.005));
      follow.follow(sun, light, focus.x, focus.y, focus.z);
      sun.updateMatrixWorld();
      sun.target.updateMatrixWorld();
      sun.shadow.updateMatrices(sun);
      focusError = Math.max(focusError, focus.distanceTo(sun.target.position));
      directionError = Math.max(
        directionError,
        surface.subVectors(sun.position, sun.target.position).distanceTo(light),
      );
      surface.set(-918, 202, 2558).applyMatrix4(sun.shadow.matrix).multiplyScalar(n);
      if (!i) start.copy(surface);
      const dx = surface.x - start.x,
        dy = surface.y - start.y;
      drift = Math.max(drift, Math.abs(dx - Math.round(dx)), Math.abs(dy - Math.round(dy)));
    }
  }
  expect(drift).toBeLessThan(1e-7);
  expect(focusError).toBeLessThan(texel * Math.SQRT1_2);
  expect(directionError).toBeLessThan(1e-8);
  sun.dispose();
});

it('pairs the low beam lobes and lights a higher strip on the right shoulder', () => {
  const light = dippedBeam();
  try {
    const data = light.map as DataTexture;
    const { width: n, data: pixels } = data.image;
    const at = (x: number, y: number) =>
      pixels![(Math.floor(n / 2 + y) * n + Math.floor(n / 2 + x)) * 4]!;
    expect(at(-12, 0)).toBeGreaterThan(at(0, 0));
    expect(at(11, 0)).toBeGreaterThan(at(0, 0));
    expect(at(30, 11)).toBeGreaterThan(at(-31, 11) * 1.5);
    expect(at(0, -8)).toBeGreaterThan(at(0, 24) * 3);
    expect(at(0, 24)).toBeGreaterThan(0);
  } finally {
    light.map!.dispose();
    light.dispose();
  }
});
