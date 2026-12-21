import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { CircuitReflection } from '../src/renderer/circuit-reflection';
import { parseTrack } from '../src/shared/circuit/track';
import { historicSpans, spanRadius } from '../src/renderer/circuit-location';
import type { grove } from '../src/renderer/circuit-grove';

it('bounds reflection storage over all three courses and leaves the roadway open below bridge decks', () => {
  for (const id of ['gp', 'north', 'south']) {
    const track = parseTrack(
      JSON.parse(readFileSync('public/circuits/' + id + '.json', 'utf8')),
      id,
    );
    const atlas = new CircuitReflection(track);
    try {
      const { width, height, data } = atlas.field.image;
      if (!(data instanceof Uint8Array)) throw Error('Expected RGBA8');
      expect(width * height * 4).toBeLessThan(8 * 1024 * 1024);
      if (id === 'south') {
        for (const i of historicSpans) {
          atlas.building(track.points[i]!, 0, 6.49, 0, 24.1, 1.03, spanRadius(i) * 2);
        }
        expect(atlas['decks']).toHaveLength(historicSpans.length);
        expect(data.some((n) => n !== 0)).toBe(false);
      }
      const p = track.points[0]!;
      atlas.building(p, 25, 7, 0, 12, 14, 8);
      const stands: ReturnType<typeof grove> = {
        fir: [],
        beech: [],
        spruce: [],
        birch: [],
        hazel: [],
        scree: [],
        bracken: [],
      };
      // Overlap a short tree with a tall one in both orders. The crown
      // envelope must be independent of the order of the instanced meshes.
      const x = Math.round(p.x / 4) * 4,
        z = Math.round(p.z / 4) * 4;
      for (const h of [12, 24, 13])
        stands.spruce.push({ center: [x, p.y, z], size: [16, h, 16], yaw: 0, color: 0xffffff });
      atlas.canopy(stands);
      let crown = 0,
        roof = 0;
      for (let i = 0; i < data.length; i += 4) {
        crown = Math.max(crown, data[i]!);
        roof = Math.max(roof, data[i + 2]!);
      }
      expect(Math.abs((crown * 384) / 255 - p.y - 24)).toBeLessThan(0.76);
      expect(roof).toBeGreaterThan(0);
    } finally {
      atlas.field.dispose();
    }
  }
});
