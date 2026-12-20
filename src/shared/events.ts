import type {
  CurbStopStyle,
  DispatchPhase,
  PassengerTier,
  SettlementReport,
  TimeOfDay,
  TroubleKind,
  TurnManeuver,
} from './phase2-types';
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
 * Core 120Hz physics events reuse pooled slots with zero heap allocations.
 * Lower-frequency Phase 2 gameplay events (curb stop, reroute, settlement, trouble)
 * are stored directly in the ring without touching hot-loop allocations.
 */
export class SimEventBus {
  private readonly capacity: number;
  private readonly listeners: SimEventListener[] = [];
  private readonly ring: SimEvent[];
  private writeIndex = 0;
  private count = 0;
  private totalEmitted = 0;

  constructor(capacity = 256) {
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
    targetId: string | null = null,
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
    event.targetId = targetId;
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

  emitNavReroute(
    tick: number,
    simTimeSec: number,
    reason: 'off_route' | 'trouble' | 'target_changed',
    avoidedUturn: boolean,
    newRouteLengthM: number,
  ): void {
    this.pushEvent({
      type: 'nav_reroute',
      tick,
      simTimeSec,
      reason,
      avoidedUturn,
      newRouteLengthM,
    });
  }

  emitNavTurnCue(
    tick: number,
    simTimeSec: number,
    maneuver: TurnManeuver,
    distanceM: number,
    streetName: string,
  ): void {
    this.pushEvent({
      type: 'nav_turn_cue',
      tick,
      simTimeSec,
      maneuver,
      distanceM,
      streetName,
    });
  }

  emitCurbStop(
    tick: number,
    simTimeSec: number,
    phase: 'start' | 'waiting' | 'complete' | 'cancelled',
    purpose: 'pickup' | 'dropoff',
    style: CurbStopStyle,
    anchorId: string,
    hazardLightsOn: boolean,
  ): void {
    this.pushEvent({
      type: 'curb_stop',
      tick,
      simTimeSec,
      phase,
      purpose,
      style,
      anchorId,
      hazardLightsOn,
    });
  }

  emitCallUpdate(
    tick: number,
    simTimeSec: number,
    phase: DispatchPhase,
    callId: number,
    tier: PassengerTier,
  ): void {
    this.pushEvent({
      type: 'call_update',
      tick,
      simTimeSec,
      phase,
      callId,
      tier,
    });
  }

  emitSettlement(tick: number, simTimeSec: number, report: SettlementReport): void {
    this.pushEvent({
      type: 'settlement',
      tick,
      simTimeSec,
      report,
    });
  }

  emitTroubleSpawned(
    tick: number,
    simTimeSec: number,
    troubleId: string,
    kind: TroubleKind,
    edgeId: string,
  ): void {
    this.pushEvent({
      type: 'trouble_spawned',
      tick,
      simTimeSec,
      troubleId,
      kind,
      edgeId,
    });
  }

  emitDeadlockResolved(
    tick: number,
    simTimeSec: number,
    npcId: number,
    method: 'yield_override' | 'despawn',
    waitSec: number,
  ): void {
    this.pushEvent({
      type: 'traffic_deadlock_resolved',
      tick,
      simTimeSec,
      npcId,
      method,
      waitSec,
    });
  }

  emitNearMiss(
    tick: number,
    simTimeSec: number,
    clearanceM: number,
    speedMs: number,
    npcId: number,
  ): void {
    this.pushEvent({
      type: 'near_miss',
      tick,
      simTimeSec,
      clearanceM,
      speedMs,
      npcId,
    });
  }

  emitCollisionExempt(tick: number, simTimeSec: number, impulseNs: number): void {
    this.pushEvent({
      type: 'collision_exempt',
      tick,
      simTimeSec,
      impulseNs,
      reason: 'auto_stop',
    });
  }

  emitPotholeHit(
    tick: number,
    simTimeSec: number,
    potholeId: string,
    severity: number,
    x: number,
    y: number,
    z: number,
  ): void {
    this.pushEvent({
      type: 'pothole_hit',
      tick,
      simTimeSec,
      potholeId,
      severity,
      worldPos: { x, y, z },
    });
  }

  emitChunkTransition(
    tick: number,
    simTimeSec: number,
    cx: number,
    cz: number,
    activeChunkCount: number,
    activeStaticColliders: number,
  ): void {
    this.pushEvent({
      type: 'chunk_transition',
      tick,
      simTimeSec,
      cx,
      cz,
      activeChunkCount,
      activeStaticColliders,
    });
  }

  emitTimeOfDayChange(
    tick: number,
    simTimeSec: number,
    previous: TimeOfDay,
    current: TimeOfDay,
  ): void {
    this.pushEvent({
      type: 'time_of_day_change',
      tick,
      simTimeSec,
      previous,
      current,
    });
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

  private pushEvent(event: SimEvent): void {
    const slot = this.nextSlot();
    this.ring[slot] = event;
    this.notify(event);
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
        targetId: ev.targetId ?? null,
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
    case 'settlement':
      return {
        ...ev,
        report: { ...ev.report },
      };
    case 'pothole_hit':
      return {
        ...ev,
        worldPos: { x: ev.worldPos.x, y: ev.worldPos.y, z: ev.worldPos.z },
      };
    default:
      return { ...ev };
  }
}
