import type { Mesh, MeshLambertMaterial } from 'three';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import assert from 'node:assert/strict';

// Revisit just the differing pixels of the historic reference. Report the
// native pair and the separate Canvas2D diagnostic independently.
export function changedPixels(dir: string, key: string, group: string) {
  function rgb(suffix: string) {
    return execFileSync(
      'ffmpeg',
      [
        '-v',
        'error',
        '-i',
        join(dir, group + suffix, key + '.png'),
        '-pix_fmt',
        'rgb24',
        '-f',
        'rawvideo',
        '-',
      ],
      { maxBuffer: 4_000_000 },
    );
  }
  const a = rgb('-views'),
    b = rgb('-repeat');
  assert(a.length === b.length && a.length === 1280 * 720 * 3);
  const points = [];
  for (let i = 0; i < a.length; i += 3) {
    const delta = Math.max(
      Math.abs(a[i]! - b[i]!),
      Math.abs(a[i + 1]! - b[i + 1]!),
      Math.abs(a[i + 2]! - b[i + 2]!),
    );
    if (delta > 1) points.push({ pixel: i / 3, delta });
  }
  return points;
}

// Executed inside the page only on a dedicated revisit. Change one
// material group at a time and let depth testing retain all occluders.
export function isolateLayers(points: ReturnType<typeof changedPixels>) {
  const stage = window.zipSession?.renderer;
  if (!stage) throw Error('Missing legacy layers');
  const surface = stage['renderer'];
  const { scene } = stage['built'];
  const camera = stage['cameraRig'].camera;
  const canvas = document.createElement('canvas');
  canvas.width = surface.domElement.width;
  canvas.height = surface.domElement.height;
  if (canvas.width !== 1280 || canvas.height !== 720) throw Error('Wrong readback size');
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.globalCompositeOperation = 'copy';
  const { read } = {
    read() {
      surface.render(scene, camera.clone());
      ctx.drawImage(surface.domElement, 0, 0);
      const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      return points.map(({ pixel }) => Array.from(rgba.subarray(4 * pixel, 4 * pixel + 3)));
    },
  };
  const normal = read();
  const groups: Record<string, Mesh[]> = {};
  scene.traverseVisible((obj) => {
    if (!('isMesh' in obj)) return;
    const mesh = obj as Mesh;
    const mat = mesh.material as MeshLambertMaterial;
    if (!(mat.map?.image instanceof HTMLCanvasElement)) return;
    const { width, height } = mat.map.image;
    const name = width + 'x' + height;
    (groups[name] ??= []).push(mesh);
  });
  const { changes } = {
    changes() {
      const other = read();
      return normal.map((rgb, i) => Math.max(...rgb.map((c, j) => Math.abs(c - other[i]![j]!))));
    },
  };
  const repeat = changes();
  const hidden: Record<string, number[]> = {};
  for (const [name, objects] of Object.entries(groups)) {
    try {
      for (const obj of objects) obj.visible = false;
      hidden[name] = changes();
    } finally {
      for (const obj of objects) obj.visible = true;
    }
  }
  surface.render(scene, camera.clone());
  return { points, normal, repeat, hidden };
}
