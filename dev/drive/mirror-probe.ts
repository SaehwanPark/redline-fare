import type { Plugin } from 'vite';
import { PerspectiveCamera, RenderTarget, Quaternion, Vector3, type Scene } from 'three';
import type { WebGPURenderer } from 'three/webgpu';

// Price a lower bound for a conventional rear-view mirror. Render a small,
// single-sampled rear texture before the normal frame. No HUD composite.
export function mirrorPass() {
  const lens = new PerspectiveCamera(24, 320 / 90, 0.2, 180);
  const back = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI);
  const surface = new RenderTarget(320, 90, { samples: 0 });
  return {
    draw(device: WebGPURenderer, scene: Scene) {
      const r = window.driveHooks?.renderer;
      const cabin = r?.view.cabin;
      if (!cabin?.group.visible) return;
      const q = r['interpQuat'];
      lens.position
        .set(0, cabin.layout.roof, -cabin.layout.z + 0.4)
        .applyQuaternion(q)
        .add(r['interpPos']);
      lens.quaternion.multiplyQuaternions(q, back);
      cabin.group.visible = false;
      device.setRenderTarget(surface);
      try {
        device.render(scene, lens);
      } finally {
        device.setRenderTarget(null);
        cabin.group.visible = true;
      }
    },
    dispose() {
      surface.dispose();
    },
  };
}

export const mirrorProbe: Plugin = {
  name: 'measure-extra-render',
  enforce: 'pre',
  transform(code, id) {
    if (!id.endsWith('/src/renderer/create-renderer.ts')) return;
    return (
      "import {mirrorPass} from '../../dev/drive/mirror-probe';\n" +
      code
        .replace(
          'await gpuRenderer.init();',
          'await gpuRenderer.init(); const mirror=mirrorPass();',
        )
        .replace(
          'gpuRenderer.render(scene, camera);',
          'mirror.draw(gpuRenderer,scene);gpuRenderer.render(scene,camera);',
        )
        .replace('gpuRenderer.dispose();', 'mirror.dispose();gpuRenderer.dispose();')
    );
  },
};
