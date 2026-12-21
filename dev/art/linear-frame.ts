import { RenderTarget } from 'three';
import { WebGPURenderer } from 'three/webgpu';
import type { RendererController } from '../../src/renderer/renderer-controller';

// Use the exact live depth and sample count. Avoid classifying an edge
// by the colour of the background under a partially covered pixel.
export function installLinearFrame(controller: RendererController) {
  const draw = WebGPURenderer.prototype.render;
  const active: { gpu?: WebGPURenderer } = {};
  WebGPURenderer.prototype.render = function (...args) {
    active.gpu = this;
    return draw.apply(this, args);
  };
  const target = new RenderTarget(1280, 720, { samples: 4 });
  window.linearFrame = async () => {
    const { gpu } = active;
    if (!gpu || gpu.domElement !== controller['renderer'].domElement)
      throw Error('Wrong camera surface');
    try {
      gpu.setRenderTarget(target);
      gpu.render(controller['built'].scene, controller['cameraRig'].camera.clone());
      const out = await gpu.readRenderTargetPixelsAsync(target, 0, 0, 1280, 720);
      return new Uint8Array(out.buffer, out.byteOffset, out.byteLength);
    } finally {
      gpu.setRenderTarget(null);
    }
  };
}
declare global {
  interface Window {
    linearFrame?: () => Promise<Uint8Array>;
  }
}
