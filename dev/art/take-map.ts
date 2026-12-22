// The city clock drives game RAFs manually. Preact queues the map paint
// after commit and has a 35 ms fallback if no next RAF arrives. Leave the
// simulation paused while that task, then a native composition, complete.
export async function mapPaint(wait: boolean) {
  if (wait) {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await new Promise(window.nativeFrame!);
  }
  const map = document.querySelector<HTMLCanvasElement>('.hud-minimap canvas')!;
  const { x, y, width, height } = map.getBoundingClientRect();
  const data = map.getContext('2d')!.getImageData(0, 0, map.width, map.height).data;
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)));
  return { box: [x, y, width, height], digest };
}
