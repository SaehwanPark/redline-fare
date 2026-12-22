import { expect, it } from 'vitest';
import { graphicsError } from '../dev/browser/graphics-errors';

it('rejects failed draws and shader failures even when Chrome reports only a warning', () => {
  for (const message of [
    'GL_INVALID_OPERATION: glDrawArrays: Vertex shader input type does not match the type of the bound vertex attribute.',
    'WebGL warning: GL_INVALID_FRAMEBUFFER_OPERATION: glDrawElements',
    'GL_OUT_OF_MEMORY',
    'GL_CONTEXT_LOST_WEBGL',
    'Validation Error: GPUDevice',
    'THREE.WebGLProgram: Shader Error 0',
  ])
    expect(message).toMatch(graphicsError);
  expect('WebGL: GPU stall due to ReadPixels').not.toMatch(graphicsError);
  expect('Fallback renderer initialized').not.toMatch(graphicsError);
});
