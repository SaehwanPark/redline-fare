import { RendererController } from '../../src/renderer/renderer-controller';

// Probe the same view after the last still. At tick 540 the centre of
// each night view contains only water above the coping and stone below.
export function quayLight() {
  const render = RendererController.prototype.renderFrame;
  const latest: { current?: RendererController } = {};
  RendererController.prototype.renderFrame = function (...args) {
    latest.current = this;
    return render.apply(this, args);
  };
  return () => {
    const { current } = latest;
    if (!current) throw Error('Missing renderer');
    const { scene, quayBeam } = current['built'];
    const camera = current['cameraRig'].camera;
    const lights = current['lights']?.['mesh'];
    const renderer = current['renderer'];
    const { width, height } = renderer.domElement;
    if (!lights?.visible || width !== 1280 || height !== 720)
      throw Error(
        'Unexpected light probe view ' +
          JSON.stringify({ width, height, visible: lights?.visible }),
      );
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.globalCompositeOperation = 'copy';
    const paint = () => {
      renderer.render(scene, camera.clone());
      ctx.drawImage(renderer.domElement, 0, 0);
      return ctx.getImageData(0, 0, width, height).data;
    };
    const original = paint();
    const difference = (other: Uint8ClampedArray) => {
      const region = (x0: number, y0: number, x1: number, y1: number) => {
        let changed = 0,
          peak = 0;
        for (let y = y0; y < y1; y++)
          for (let x = x0; x < x1; x++) {
            const i = 4 * (width * y + x);
            const delta =
              ((original[i]! - other[i]!) * 54 +
                (original[i + 1]! - other[i + 1]!) * 183 +
                (original[i + 2]! - other[i + 2]!) * 19) /
              256;
            if (Math.abs(delta) >= 8) changed++;
            peak = Math.max(peak, Math.abs(delta));
          }
        return { changed, peak };
      };
      return {
        water: region(360, 310, 920, 430),
        left: region(466, 452, 580, 502),
        right: region(700, 452, 814, 502),
      };
    };
    const repeat = difference(paint());
    const gain = quayBeam?.axis.z;
    try {
      lights.visible = false;
      const pools = difference(paint());
      lights.visible = true;
      if (quayBeam) quayBeam.axis.z = 0;
      return { repeat, pools, wall: difference(paint()) };
    } finally {
      lights.visible = true;
      if (quayBeam && gain !== undefined) quayBeam.axis.z = gain;
      renderer.render(scene, camera.clone());
    }
  };
}
