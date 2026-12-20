import type { NpcRenderBuffer } from '../shared/phase2-types';

export const LOCAL_VOICES = 3;
const radiusSquared = 66 * 66;

/** Select by current distance, then match IDs. Packed slots and the order of
 * the three nearest vehicles both change as traffic passes the listener. */
export class NearbyTraffic {
  private readonly closest = new Int16Array(LOCAL_VOICES);
  private readonly previous = new Int32Array(LOCAL_VOICES).fill(-1);
  private readonly costs = new Float64Array(LOCAL_VOICES);
  readonly indices = new Int16Array(LOCAL_VOICES);
  crowd = 0;

  update(x: number, z: number, cars?: Readonly<NpcRenderBuffer>) {
    this.costs.fill(radiusSquared);
    this.closest.fill(-1);
    this.indices.fill(-1);
    this.crowd = 0;
    if (!cars) {
      this.previous.fill(-1);
      return;
    }
    let active = 0;
    for (let i = 0; i < cars.count; i++) {
      const distance = (cars.posX[i]! - x) ** 2 + (cars.posZ[i]! - z) ** 2;
      if (distance < 165 * 165) active++;
      let j = LOCAL_VOICES - 1;
      if (distance >= this.costs[j]!) continue;
      while (j > 0 && distance < this.costs[j - 1]!) {
        this.costs[j] = this.costs[j - 1]!;
        this.closest[j] = this.closest[j - 1]!;
        j--;
      }
      this.costs[j] = distance;
      this.closest[j] = i;
    }
    for (let i = 0; i < LOCAL_VOICES; i++) {
      const slot = this.closest[i]!;
      if (slot < 0) break;
      active--;
      const channel = this.previous.indexOf(cars.id[slot]!);
      if (channel >= 0) {
        this.indices[channel] = slot;
        this.closest[i] = -1;
      }
    }
    this.crowd = Math.min(1, active / 14);
    for (let i = 0; i < LOCAL_VOICES; i++) {
      const slot = this.closest[i]!;
      if (slot >= 0) this.indices[this.indices.indexOf(-1)] = slot;
    }
    for (let i = 0; i < LOCAL_VOICES; i++) {
      const slot = this.indices[i]!;
      this.previous[i] = slot < 0 ? -1 : cars.id[slot]!;
    }
  }
}
