/** Pre-allocated numeric ring buffer for hot-loop telemetry smoothing and frame timing. */
export class FloatRingBuffer {
  private readonly data: Float64Array;
  private readonly capacity: number;
  private index = 0;
  private filled = 0;
  private sum = 0;

  constructor(capacity: number) {
    if (capacity <= 0) {
      throw new Error('FloatRingBuffer capacity must be positive');
    }
    this.capacity = capacity;
    this.data = new Float64Array(capacity);
  }

  push(value: number): void {
    if (this.filled === this.capacity) {
      this.sum -= this.data[this.index] ?? 0;
    } else {
      this.filled += 1;
    }
    this.data[this.index] = value;
    this.sum += value;
    this.index = (this.index + 1) % this.capacity;
  }

  clear(): void {
    this.data.fill(0);
    this.index = 0;
    this.filled = 0;
    this.sum = 0;
  }

  average(): number {
    return this.filled === 0 ? 0 : this.sum / this.filled;
  }

  count(): number {
    return this.filled;
  }

  max(): number {
    if (this.filled === 0) return 0;
    let best = this.data[0] ?? 0;
    for (let i = 1; i < this.filled; i += 1) {
      const v = this.data[i] ?? 0;
      if (v > best) best = v;
    }
    return best;
  }
}
