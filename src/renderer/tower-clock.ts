import type { BufferAttribute } from 'three';
import { TIME_STAGE_META } from '../shared/time-cycle';
import { MeshBatch, type Point } from './mesh-batch';

// All faces look outwards. The minute hand is above the hour hand, both
// behind the brass pin and in front of the lit dial.
function hands(batch: MeshBatch, height: number, hour: number) {
  const radius = height * 0.071;
  const centre = height * 0.705;
  for (let side = 0; side < 4; side++) {
    const yaw = (side * Math.PI) / 2;
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    for (const minutes of [false, true]) {
      const angle = (minutes ? hour % 1 : hour / 12) * Math.PI * 2;
      const up = Math.cos(angle),
        right = Math.sin(angle);
      const depth = radius + (minutes ? 0.289 : 0.245);
      const point = (across: number, length: number): Point => {
        const x = radius * (right * length + up * across);
        const y = radius * (up * length - right * across);
        return [c * x + s * depth, centre + y, c * depth - s * x];
      };
      const span = minutes ? 0.041 : 0.058;
      const tip = minutes ? 0.566 : 0.399;
      batch.quad(
        0x111a26,
        point(-span, -0.098),
        point(span, -0.098),
        point(span * 0.72, tip),
        point(-span * 0.72, tip),
      );
    }
  }
}

// Prepare the four clock readings at scene construction, sharing the glow
// batch. Stage switches write just 48 vertices without adding a draw call.
export function addClockHands(batch: MeshBatch, height: number) {
  const start = batch.vertexCount * 3;
  hands(batch, height, TIME_STAGE_META.midday.clockStartHour);
  const dials = new Map<number, Float32Array>();
  for (const stage of Object.values(TIME_STAGE_META)) {
    const dial = new MeshBatch();
    hands(dial, height, stage.clockStartHour);
    const geometry = dial.build();
    const data = geometry.getAttribute('position').array;
    if (!(data instanceof Float32Array)) throw Error('Clock position format');
    dials.set(stage.clockStartHour, data);
    geometry.dispose();
  }
  return (geometry: BufferAttribute, hour: number) => {
    const dial = dials.get(hour);
    if (!dial) throw Error('Unknown clock hour ' + hour);
    geometry.set(dial, start);
    geometry.needsUpdate = true;
  };
}
