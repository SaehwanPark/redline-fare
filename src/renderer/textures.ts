import * as THREE from 'three';

function createCanvas(size = 256): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context for procedural texture generation');
  }
  return { canvas, ctx };
}

function finalizeRepeatTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export function createAsphaltTexture(): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = createCanvas(size);
  ctx.fillStyle = '#5c6470';
  ctx.fillRect(0, 0, size, size);

  // Subtle deterministic speckle for speed perception
  let seed = 1337;
  for (let i = 0; i < 1600; i += 1) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const x = seed % size;
    const y = (seed >>> 8) % size;
    const shade = 78 + ((seed >>> 16) % 30);
    ctx.fillStyle = `rgb(${shade},${shade + 3},${shade + 8})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Reference grid lines (subtle whitebox metric feel)
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, size - 2, size - 2);
  ctx.beginPath();
  ctx.moveTo(size / 2, 0);
  ctx.lineTo(size / 2, size);
  ctx.moveTo(0, size / 2);
  ctx.lineTo(size, size / 2);
  ctx.stroke();

  return finalizeRepeatTexture(canvas, 40, 40);
}

export function createCobblestoneTexture(): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = createCanvas(size);
  ctx.fillStyle = '#4a433d';
  ctx.fillRect(0, 0, size, size);

  const rows = 8;
  const cols = 6;
  const cellH = size / rows;
  const cellW = size / cols;
  let seed = 777;
  for (let r = 0; r < rows; r += 1) {
    const offset = (r % 2) * (cellW * 0.5);
    for (let c = -1; c <= cols; c += 1) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const tone = 112 + (seed % 32);
      ctx.fillStyle = `rgb(${tone + 14},${tone},${tone - 14})`;
      const x = c * cellW + offset + 3;
      const y = r * cellH + 3;
      ctx.fillRect(x, y, cellW - 6, cellH - 6);
    }
  }

  return finalizeRepeatTexture(canvas, 6, 24);
}

export function createTrolleyRailTexture(): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = createCanvas(size);
  // Damp sheen slate base
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 0, size, size);

  // Subtle wet puddle streaks
  ctx.fillStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.fillRect(20, 0, 56, size);
  ctx.fillRect(175, 0, 44, size);

  // Dual steel trolley rails
  const railXs = [58, 188];
  for (const rx of railXs) {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(rx - 8, 0, 26, size);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(rx, 0, 10, size);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(rx + 2, 0, 3, size);
  }

  // Timber/concrete tie hints
  ctx.fillStyle = 'rgba(226,232,240,0.08)';
  for (let y = 0; y < size; y += 32) {
    ctx.fillRect(0, y, size, 4);
  }

  return finalizeRepeatTexture(canvas, 3, 16);
}

export function createBlobShadowTexture(traffic = false): THREE.CanvasTexture {
  const size = 128;
  const { canvas, ctx } = createCanvas(size);
  // Player tyres have independent articulated shadows. Traffic uses a single
  // instanced footprint with four darker tyre patches.
  const pixels = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const x = Math.abs((((i % size) + 0.5) / size) * 2 - 1);
    const y = Math.abs(((Math.floor(i / size) + 0.5) / size) * 2 - 1);
    const body = Math.hypot(Math.max(0, x - 0.51) * 0.84, Math.max(0, y - 0.62));
    const wheel = traffic ? 0.36 * Math.exp(-62 * ((x - 0.63) ** 2 + (y - 0.5) ** 2)) : 0;
    const shadow = 0.78 * Math.exp(-body * body * 24) + wheel;
    pixels.data[i * 4 + 3] = Math.round(255 * Math.min(0.98, shadow));
  }
  ctx.putImageData(pixels, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export function createSurfaceLabelTexture(text: string, accentHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not acquire 2D canvas context for surface label');

  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 512, 12);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 42px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 72);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Patch repairs and coarse aggregate share a tile, with a separate linear
 * roughness channel to catch grazing light on polished/wet areas. */
export function createRoadMaps() {
  const size = 512;
  const { canvas, ctx } = createCanvas(size);
  let seed = 107;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const noise = ctx.createImageData(size, size);
  for (let i = 0; i < noise.data.length; i += 4) {
    const value = 84 + Math.floor((random() + random() - 1) * 26);
    noise.data[i] = value;
    noise.data[i + 1] = value + 5;
    noise.data[i + 2] = value + 13;
    noise.data[i + 3] = 255;
  }
  ctx.putImageData(noise, 0, 0);
  for (let i = 0; i < 34; i++) {
    const x = random() * size,
      y = random() * size;
    ctx.fillStyle = i % 2 === 0 ? '#92949812' : '#090c1712';
    ctx.fillRect(x, y, random() * 71 + 6, random() * 91 + 2);
  }
  for (let i = 0; i < 4; i++) {
    ctx.strokeStyle = '#19202c54';
    ctx.lineWidth = 1.3;
    let x = random() * size,
      y = random() * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let j = 0; j < 12; j++) {
      x += random() * 17 - 6;
      y += random() * 12;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  const rough = createCanvas(256);
  rough.ctx.fillStyle = '#e4e4e4';
  rough.ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 34; i++) {
    const x = 31 + random() * 194,
      y = 31 + random() * 194;
    const gradient = rough.ctx.createRadialGradient(x, y, 0, x, y, random() * 24 + 4);
    gradient.addColorStop(0, '#888888');
    gradient.addColorStop(0.7, '#ababab95');
    gradient.addColorStop(1, '#99999900');
    rough.ctx.fillStyle = gradient;
    rough.ctx.fillRect(x - 29, y - 29, 58, 58);
  }
  const roughnessMap = finalizeRepeatTexture(rough.canvas, 0.63, 0.42);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  return { map: finalizeRepeatTexture(canvas, 1, 1), roughnessMap };
}

export function createSignTexture(entries: readonly (readonly [string, string])[], street = false) {
  const { canvas, ctx } = createCanvas(1024);
  canvas.width = 512;
  if (street) canvas.height = 96 * entries.length;
  const row = canvas.height / entries.length;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const [i, [name, bg]] of entries.entries()) {
    const y = row * i;
    ctx.fillStyle = bg;
    ctx.fillRect(0, y, 512, row);
    ctx.fillStyle = '#f5e8c6';
    ctx.font = i % 3 === 0 ? 'bold 37px Georgia,serif' : 'bold 34px system-ui';
    if (street) {
      ctx.font = 'bold 63px Arial,sans-serif';
      ctx.fillStyle = ctx.strokeStyle = '#fcffeb';
      ctx.lineWidth = 4;
      ctx.strokeRect(6, y + 7, 500, row - 14);
    }
    if (!street) {
      ctx.fillStyle = 'rgba(255,242,213,0.72)';
      if (i % 3 === 0) {
        // The narrow top strip is stretched over the fabric above the sign.
        for (let x = 12; x < 512; x += 40) ctx.fillRect(x, y + 1, 18, 4);
      }
      ctx.fillRect(6, y + row - 6, 500, 2);
      if (i % 3 === 1) {
        ctx.strokeStyle = '#e5c894';
        ctx.lineWidth = 2;
        ctx.strokeRect(8, y + 6, 496, row - 12);
      }
      ctx.fillStyle = '#fff2d5';
    }
    ctx.fillText(name, 256, y + row * 0.51, 473);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createStopPad() {
  const { canvas, ctx } = createCanvas(256);
  canvas.height = 768;
  ctx.fillStyle = 'rgba(255,255,255,0.17)';
  ctx.fillRect(0, 0, 256, 768);
  ctx.strokeStyle = 'rgba(255,255,255,0.64)';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 760);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 12;
  for (const x of [6, 250])
    for (const y of [6, 762]) {
      const dx = x === 6 ? 1 : -1,
        dy = y === 6 ? 1 : -1;
      ctx.beginPath();
      ctx.moveTo(x, y + 86 * dy);
      ctx.lineTo(x, y);
      ctx.lineTo(x + 61 * dx, y);
      ctx.stroke();
    }
  for (let i = 0; i < 10; i++) ctx.fillRect(219, 142 + i * 52, 13, 25);
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 8;
  return texture;
}

export function createStopIcon(pickup: boolean) {
  const { canvas, ctx } = createCanvas(256);
  ctx.fillStyle = pickup ? '#4acfff' : '#47f7ae';
  ctx.strokeStyle = '#08182d';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(73, 166);
  ctx.arc(128, 99, 91, Math.PI * 0.717, Math.PI * 2.283);
  ctx.lineTo(128, 244);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(128, 99, 68, 0, Math.PI * 2);
  ctx.fillStyle = '#08182d';
  ctx.fill();
  ctx.fillStyle = '#fff';
  if (pickup) {
    ctx.beginPath();
    ctx.arc(128, 75, 21, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(128, 141, 38, Math.PI, 2 * Math.PI);
    ctx.fill();
  } else {
    ctx.fillRect(92, 54, 9, 92);
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 3; j++)
        if ((i + j) % 2 === 0) ctx.fillRect(101 + 17 * i, 54 + 17 * j, 17, 17);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// Tileable wind ripples for the river. The source is a normal field, not sRGB.
export function riverNormals() {
  const n = 128;
  const data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const u = (2 * Math.PI * (i % n)) / n,
      v = (2 * Math.PI * Math.floor(i / n)) / n;
    const swell = Math.sin(u * 3 + v * 9) + Math.cos(u * 5 - v * 13);
    const detail = Math.sin(u * 14 + v * 21 + 1.8 * swell);
    data[i * 4] = 128 + 34 * Math.cos(u * 13 + v * 6 + swell) + 15 * detail;
    data[i * 4 + 1] = 128 + 30 * swell + 47 * detail;
    data[i * 4 + 2] = 238;
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, n, n);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.7, 63);
  tex.generateMipmaps = true;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}
