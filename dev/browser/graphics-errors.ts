// Chrome can reject an entire draw without throwing. WebGL reports it
// as a console warning, including when running through WebGPURenderer.
export const graphicsError =
  /validation error|shader error|\bGL_(?:INVALID_\w+|OUT_OF_MEMORY|CONTEXT_LOST\w*)\b/i;
