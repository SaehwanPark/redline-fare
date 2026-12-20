// Count native draw commands for each keyboard replay frame. A HUD sample
// taken every few frames can miss budget overruns during a turn.
declare global {
  interface Window {
    drawCount: { webgpu: number; webgl2: number };
  }
}

export function installDrawCounter(fallback: boolean) {
  if (fallback) Object.defineProperty(navigator, 'gpu', { value: undefined });
  const counter = { webgpu: 0, webgl2: 0 };
  window.drawCount = counter;
  for (const [api, constructor, methods] of [
    [
      'webgpu',
      'GPURenderPassEncoder',
      ['draw', 'drawIndexed', 'drawIndirect', 'drawIndexedIndirect'],
    ],
    [
      'webgl2',
      'WebGL2RenderingContext',
      [
        'drawElements',
        'drawArrays',
        'drawElementsInstanced',
        'drawArraysInstanced',
        'drawRangeElements',
      ],
    ],
  ] as const) {
    const prototype = Reflect.get(window, constructor)?.prototype;
    if (!prototype) continue;
    for (const method of methods) {
      const descriptor = Object.getOwnPropertyDescriptor(prototype, method);
      if (typeof descriptor?.value !== 'function') continue;
      Object.defineProperty(prototype, method, {
        ...descriptor,
        value: new Proxy(descriptor.value, {
          apply(fn, receiver, args) {
            counter[api]++;
            return Reflect.apply(fn, receiver, args);
          },
        }),
      });
    }
  }
}

export function measureDraws(keys: string[]) {
  const samples = [];
  const counter = window.drawCount;
  for (const key of keys) {
    const before = counter.webgpu + counter.webgl2;
    window.replayKeys([key]);
    const warning = document.querySelector('.dc-tires b');
    if (warning && Number(document.querySelector('.dc-speed > b')?.textContent) <= 65)
      throw Error('Low-speed tire warning ' + warning.textContent);
    samples.push(counter.webgpu + counter.webgl2 - before);
  }
  return samples;
}
