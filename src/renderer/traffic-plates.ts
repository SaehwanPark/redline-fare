import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat } from 'three';
import { MAX_NPC_SLOTS } from '../shared/phase2-types';

// A single red-channel atlas, 64x20 per slot. Each 3x5 glyph has a
// two-texel stroke. Leave room at both ends for the painted bands.
const glyphs: Record<string, number[]> = {
  D: [6, 5, 5, 5, 6],
  L: [4, 4, 4, 4, 7],
  0: [7, 5, 5, 5, 7],
  1: [2, 6, 2, 2, 7],
  2: [7, 1, 7, 4, 7],
  3: [7, 1, 7, 1, 7],
  4: [5, 5, 7, 1, 1],
  5: [7, 4, 7, 1, 7],
  6: [7, 4, 7, 5, 7],
  7: [7, 1, 2, 2, 2],
  8: [7, 5, 7, 5, 7],
  9: [7, 5, 7, 1, 7],
};

export function fleetPlates() {
  const data = new Uint8Array(64 * 20 * MAX_NPC_SLOTS);
  for (let id = 0; id < MAX_NPC_SLOTS; id++) {
    const label = 'DL ' + (1047 + id * 127);
    for (let j = 0; j < label.length; j++) {
      const glyph = glyphs[label[j]!];
      if (!glyph) continue;
      for (let y = 0; y < 10; y++)
        for (let x = 0; x < 6; x++) {
          if (glyph[y >> 1]! & (4 >> (x >> 1))) data[(id * 20 + y + 5) * 64 + j * 8 + x + 5] = 255;
        }
    }
  }
  const atlas = new DataTexture(data, 64, 20 * MAX_NPC_SLOTS, RedFormat);
  atlas.generateMipmaps = true;
  atlas.minFilter = LinearMipmapLinearFilter;
  atlas.magFilter = LinearFilter;
  atlas.needsUpdate = true;
  return atlas;
}
