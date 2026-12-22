import { expect, it } from 'vitest';
import { BufferAttribute, Mesh } from 'three';
import { PHILLY_WORLD_LAYOUT } from '../src/data/philly-city';
import { buildLandmarks } from '../src/renderer/landmarks';
import { TIME_STAGE_META } from '../src/shared/time-cycle';

it('reads the HUD time on both hands on all eight faces and reuses their lit batch', () => {
  const towers = PHILLY_WORLD_LAYOUT.landmarks!.filter(
    (l) => l.kind === 'city_hall' || l.kind === 'independence_hall',
  );
  expect(towers).toHaveLength(2);
  const halls = buildLandmarks(towers, undefined);
  try {
    const meshCount = () => halls.group.children.reduce((n, c) => n + c.children.length, 0);
    expect(meshCount()).toBe(4);
    const clocks = towers.map((tower) => {
      const face = halls.group.getObjectByName(tower.kind + ' clock');
      if (!(face instanceof Mesh)) throw Error(tower.kind);
      const positions: unknown = face.geometry.getAttribute('position');
      if (!(positions instanceof BufferAttribute)) throw Error(tower.kind);
      return { tower, positions, data: positions.array, first: positions.count - 48 };
    });
    for (const stage of [...Object.values(TIME_STAGE_META), TIME_STAGE_META.morning_rush]) {
      const [hours, minutes] = stage.clockLabel.split(':').map(Number);
      const time = hours! * 60 + minutes!;
      halls.update(1, stage.clockStartHour);
      for (const { tower, positions, data, first } of clocks) {
        const height = tower.heightM;
        const version = positions.version;
        halls.update(0, stage.clockStartHour);
        expect(positions.version).toBe(version);
        expect(positions.array).toBe(data);
        let vertex = first;
        for (let i = 0; i < 4; i++) {
          const yaw = (i * Math.PI) / 2;
          for (const period of [720, 60]) {
            // Read the midpoint at the far end of the quad independently of
            // its vertex thickness, face orientation and wall position.
            const x = (positions.getX(vertex + 2) + positions.getX(vertex + 5)) / 2;
            const y =
              (positions.getY(vertex + 2) + positions.getY(vertex + 5)) / 2 - height * 0.705;
            const z = (positions.getZ(vertex + 2) + positions.getZ(vertex + 5)) / 2;
            const right = x * Math.cos(yaw) - z * Math.sin(yaw);
            const depth = z * Math.cos(yaw) + x * Math.sin(yaw) - height * 0.071;
            expect(depth).toBeGreaterThan(0.205);
            expect(depth).toBeLessThan(0.36);
            const hand = Math.atan2(right, y);
            const expected = ((time % period) * 2 * Math.PI) / period;
            expect(Math.cos(hand - expected)).toBeCloseTo(1, 9);
            expect(Math.hypot(right, y) / (height * 0.071)).toBeCloseTo(
              period === 720 ? 0.399 : 0.566,
              5,
            );
            vertex += 6;
          }
        }
      }
    }
    expect(meshCount()).toBe(4);
  } finally {
    halls.dispose();
  }
});
