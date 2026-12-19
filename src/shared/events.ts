import type {
  CollisionEvent,
  ResetEvent,
  ShiftEvent,
  SimEvent,
  SurfaceChangeEvent,
  SurfaceTag,
} from './types';

export type SimEventListener = (event: Readonly<SimEvent>) => void;

/**
 * Fixed-capacity pre-allocated event queue and listener broadcaster.
 * Emitting during the 120Hz physics loop reuses pooled event slots with zero heap allocations.
 */
export class SimEventBus {
  private readonly capacity: number;
  private readonly listeners: SimEventListener[] = [];
  private readonly ring: SimEvent[];
  private writeIndex = 0;
  private count = 0;
  private totalEmitted = 0;

  constructor(capacity = 128) {
    this.capacity = capacity;
    this.ring = new Array<SimEvent>(capacity);
    for (let i = 0; i < capacity; i += 1) {
      this.ring[i] = {
        type: 'reset',
        tick: 0,
        simTimeSec: 0,
        reason: 'api_reset',
      };
    }
  }

  subscribe(listener: SimEventListener): () => void {
    this.listeners.push(listener);
    return () => {
      const idx = this.listeners.indexOf(listener);
      if (idx >= 0) this.listeners.splice(idx, 1);
    };
  }

  clearHistory(): void {
    this.writeIndex = 0;
    this.count = 0;
  }

  emitCollision(
    tick: number,
    simTimeSec: number,
    impulseNs: number,
    x: number,
    y: number,
    z: number,
    targetKind: CollisionEvent['targetKind'],
    surface: SurfaceTag,
  ): void {
    const slot = this.nextSlot();
    const event = this.ensureCollisionSlot(slot);
    event.tick = tick;
    event.simTimeSec = simTimeSec;
    event.impulseNs = impulseNs;
    event.worldPos.x = x;
    event.worldPos.y = y;
    event.worldPos.z = z;
    event.targetKind = targetKind;
    event.surface = surface;
    this.notify(event);
  }

  emitSurfaceChange(
    tick: number,
    simTimeSec: number,
    previous: SurfaceTag,
    current: SurfaceTag,
  ): void {
    const slot = this.nextSlot();
    const event = this.ensureSurfaceSlot(slot);
    event.tick = tick;
    event.simTimeSec = simTimeSec;
    event.previous = previous;
    event.current = current;
    this.notify(event);
  }

  emitShift(tick: number, simTimeSec: number, previousGear: number, currentGear: number): void {
    const slot = this.nextSlot();
    const event = this.ensureShiftSlot(slot);
    event.tick = tick;
    event.simTimeSec = simTimeSec;
    event.previousGear = previousGear;
    event.currentGear = currentGear;
    this.notify(event);
  }

  emitReset(tick: number, simTimeSec: number, reason: ResetEvent['reason']): void {
    const slot = this.nextSlot();
    const event = this.ensureResetSlot(slot);
    event.tick = tick;
    event.simTimeSec = simTimeSec;
    event.reason = reason;
    this.notify(event);
  }

  /** Copies events with tick >= sinceTick into out (non-hot-path inspection for MCP/HUD). */
  collectSince(sinceTick: number, out: SimEvent[]): SimEvent[] {
    out.length = 0;
    const start = (this.writeIndex - this.count + this.capacity) % this.capacity;
    for (let i = 0; i < this.count; i += 1) {
      const ev = this.ring[(start + i) % this.capacity];
      if (ev && ev.tick >= sinceTick) {
        out.push(cloneSimEvent(ev));
      }
    }
    return out;
  }

  getTotalEmitted(): number {
    return this.totalEmitted;
  }

  private nextSlot(): number {
    const slot = this.writeIndex;
    this.writeIndex = (this.writeIndex + 1) % this.capacity;
    if (this.count < this.capacity) this.count += 1;
    this.totalEmitted += 1;
    return slot;
  }

  private notify(event: Readonly<SimEvent>): void {
    for (let i = 0; i < this.listeners.length; i += 1) {
      this.listeners[i]?.(event);
    }
  }

  private ensureCollisionSlot(index: number): CollisionEvent {
    const existing = this.ring[index];
    if (existing && existing.type === 'collision') return existing;
    const created: CollisionEvent = {
      type: 'collision',
      tick: 0,
      simTimeSec: 0,
      impulseNs: 0,
      worldPos: { x: 0, y: 0, z: 0 },
      targetKind: 'wall',
      surface: 'asphalt',
    };
    this.ring[index] = created;
    return created;
  }

  private ensureSurfaceSlot(index: number): SurfaceChangeEvent {
    const existing = this.ring[index];
    if (existing && existing.type === 'surface_change') return existing;
    const created: SurfaceChangeEvent = {
      type: 'surface_change',
      tick: 0,
      simTimeSec: 0,
      previous: 'asphalt',
      current: 'asphalt',
    };
    this.ring[index] = created;
    return created;
  }

  private ensureShiftSlot(index: number): ShiftEvent {
    const existing = this.ring[index];
    if (existing && existing.type === 'shift') return existing;
    const created: ShiftEvent = {
      type: 'shift',
      tick: 0,
      simTimeSec: 0,
      previousGear: 1,
      currentGear: 1,
    };
    this.ring[index] = created;
    return created;
  }

  private ensureResetSlot(index: number): ResetEvent {
    const existing = this.ring[index];
    if (existing && existing.type === 'reset') return existing;
    const created: ResetEvent = {
      type: 'reset',
      tick: 0,
      simTimeSec: 0,
      reason: 'manual',
    };
    this.ring[index] = created;
    return created;
  }
}

function cloneSimEvent(ev: Readonly<SimEvent>): SimEvent {
  switch (ev.type) {
    case 'collision':
      return {
        type: 'collision',
        tick: ev.tick,
        simTimeSec: ev.simTimeSec,
        impulseNs: ev.impulseNs,
        worldPos: { x: ev.worldPos.x, y: ev.worldPos.y, z: ev.worldPos.z },
        targetKind: ev.targetKind,
        surface: ev.surface,
      };
    case 'surface_change':
      return {
        type: 'surface_change',
        tick: ev.tick,
        simTimeSec: ev.simTimeSec,
        previous: ev.previous,
        current: ev.current,
      };
    case 'shift':
      return {
        type: 'shift',
        tick: ev.tick,
        simTimeSec: ev.simTimeSec,
        previousGear: ev.previousGear,
        currentGear: ev.currentGear,
      };
    case 'reset':
      return {
        type: 'reset',
        tick: ev.tick,
        simTimeSec: ev.simTimeSec,
        reason: ev.reason,
      };
  }
}
