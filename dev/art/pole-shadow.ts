import * as THREE from 'three';
import { RendererController } from '../../src/renderer/renderer-controller';

// Freeze the game. Replace just the selected instance with an identical
// standalone mesh and toggle its shadow casting. The pole itself remains
// visible, so highlights and the lamps behind it cannot count as a shadow.
export function shadowProbe() {
  const render = RendererController.prototype.renderFrame;
  const latest: { controller?: RendererController } = {};
  RendererController.prototype.renderFrame = function (...args) {
    latest.controller = this;
    return render.apply(this, args);
  };
  return (masts: THREE.InstancedMesh, index: number) => {
    if (index < 0) throw Error('No mast in shadow probe');
    const active = latest.controller;
    if (!active) throw Error('No rendered frame');
    const { scene } = active['built'];
    const camera = active['cameraRig'].camera;
    const renderer = active['renderer'];
    const canvas = document.createElement('canvas');
    const { width, height } = renderer.domElement;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const casts = masts.castShadow;
    const copy = new THREE.Mesh(masts.geometry, masts.material);
    copy.matrixAutoUpdate = false;
    copy.frustumCulled = false;
    masts.getMatrixAt(index, copy.matrix);
    copy.matrixWorldNeedsUpdate = true;
    copy.receiveShadow = masts.receiveShadow;
    masts.parent!.add(copy);
    const blank = new THREE.Matrix4().makeTranslation(0, -5000, 0);
    masts.setMatrixAt(index, blank);
    masts.instanceMatrix.needsUpdate = true;
    function sample(cast: boolean) {
      copy.castShadow = cast;
      // ShadowNode caches each camera once per animation frame.
      // A clone invalidates only that cache, retaining the projection.
      renderer.render(scene, camera.clone());
      ctx.drawImage(renderer.domElement, 0, 0);
      return ctx.getImageData(0, 0, width, height).data;
    }
    function measure() {
      const lit = sample(false),
        shadow = sample(casts);
      let pixels = 0,
        peak = 0,
        x = 0,
        y = 0,
        sum = 0;
      for (let i = 0; i < lit.length; i += 4) {
        const change =
          lit[i]! + lit[i + 1]! + lit[i + 2]! - shadow[i]! - shadow[i + 1]! - shadow[i + 2]!;
        if (change <= 3) continue;
        peak = Math.max(peak, change);
        pixels++;
        x += ((i / 4) % width) * change;
        y += Math.floor(i / 4 / width) * change;
        sum += change;
      }
      return { cast: casts, pixels, peak, x: sum ? x / sum : 0, y: sum ? y / sum : 0 };
    }
    const casters: THREE.Object3D[] = [];
    try {
      const visible = measure();
      // At night the entire junction may already be in a building's
      // shadow. Preserve colour and depth but isolate the mast for a
      // second, independent measurement of its projected footprint.
      scene.traverseVisible((o) => {
        if (o !== copy && o instanceof THREE.Mesh && o.castShadow) {
          casters.push(o);
          o.castShadow = false;
        }
      });
      return { ...visible, isolated: measure() };
    } finally {
      for (const mesh of casters) mesh.castShadow = true;
      copy.removeFromParent();
      masts.setMatrixAt(index, copy.matrix);
      masts.instanceMatrix.needsUpdate = true;
      // ShadowNode caches each camera once per animation frame.
      // A clone invalidates only that cache, retaining the projection.
      renderer.render(scene, camera.clone());
    }
  };
}
