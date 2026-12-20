import type RAPIER from '@dimforge/rapier3d-compat';
import {
  DEFAULT_CHUNK_SIZE_M,
  fillActiveChunkIndices3x3,
  chunkAxis,
  type CityChunkDef,
} from '../shared/city-pack';

export interface ChunkStaticBodies {
  readonly buildings: readonly RAPIER.RigidBody[];
  readonly walls: readonly RAPIER.RigidBody[];
  readonly curbs: readonly RAPIER.RigidBody[];
  readonly landmarks: readonly (RAPIER.RigidBody | null)[];
}

export interface ChunkActivationStats {
  cx: number;
  cz: number;
  activeChunkCount: number;
  totalChunkCount: number;
  activeStaticColliders: number;
  totalStaticColliders: number;
  changed: boolean;
}

/**
 * Manages 200m x 200m spatial chunk activation for static Rapier bodies.
 * Only static colliders intersecting the player's 3x3 chunk neighborhood stay enabled.
 * Fast-path is an integer (cx, cz) check with zero allocations per physics tick.
 */
export class ChunkColliderManager {
  private readonly chunks: readonly CityChunkDef[] | null;
  private readonly halfExtentM: number;
  private readonly chunkSizeM: number;
  private readonly gridCount: number;
  private readonly bodies: ChunkStaticBodies;
  private readonly totalStaticColliders: number;

  private readonly buildingDesired: Uint8Array;
  private readonly broken: Uint8Array;
  private readonly wallDesired: Uint8Array;
  private readonly curbDesired: Uint8Array;
  private readonly landmarkDesired: Uint8Array;
  private readonly buildingState: Uint8Array;
  private readonly wallState: Uint8Array;
  private readonly curbState: Uint8Array;
  private readonly landmarkState: Uint8Array;
  private readonly activeScratch: number[] = [];

  private lastCx = -1;
  private lastCz = -1;
  private activeChunkCount = 0;
  private activeStaticColliders = 0;

  readonly stats: ChunkActivationStats;

  constructor(
    halfExtentM: number,
    chunkSizeM: number | undefined,
    gridCount: number | undefined,
    chunks: readonly CityChunkDef[] | undefined,
    bodies: ChunkStaticBodies,
  ) {
    this.halfExtentM = halfExtentM;
    this.chunkSizeM = chunkSizeM ?? DEFAULT_CHUNK_SIZE_M;
    this.gridCount = gridCount ?? Math.max(1, Math.ceil((halfExtentM * 2) / this.chunkSizeM));
    this.chunks = chunks && chunks.length > 0 ? chunks : null;
    this.bodies = bodies;

    const landmarkSolidCount = bodies.landmarks.reduce((sum, b) => sum + (b ? 1 : 0), 0);
    this.totalStaticColliders =
      bodies.buildings.length + bodies.walls.length + bodies.curbs.length + landmarkSolidCount;

    this.buildingDesired = new Uint8Array(bodies.buildings.length);
    this.broken = new Uint8Array(bodies.walls.length);
    this.wallDesired = new Uint8Array(bodies.walls.length);
    this.curbDesired = new Uint8Array(bodies.curbs.length);
    this.landmarkDesired = new Uint8Array(bodies.landmarks.length);
    this.buildingState = new Uint8Array(bodies.buildings.length);
    this.wallState = new Uint8Array(bodies.walls.length);
    this.curbState = new Uint8Array(bodies.curbs.length);
    this.landmarkState = new Uint8Array(bodies.landmarks.length);

    if (this.chunks === null) {
      // Non-chunked legacy layout (Phase 1 whitebox / Phase 2 mini city): keep everything enabled.
      this.buildingState.fill(1);
      this.wallState.fill(1);
      this.wallDesired.fill(1);
      this.curbState.fill(1);
      this.landmarkState.fill(1);
      this.activeChunkCount = 1;
      this.activeStaticColliders = this.totalStaticColliders;
    } else {
      // Start all chunked static bodies disabled until first update(x, z) activates 3x3 window.
      for (const b of bodies.buildings) b.setEnabled(false);
      for (const w of bodies.walls) w.setEnabled(false);
      for (const c of bodies.curbs) c.setEnabled(false);
      for (const l of bodies.landmarks) l?.setEnabled(false);
    }

    this.stats = {
      cx: 0,
      cz: 0,
      activeChunkCount: this.activeChunkCount,
      totalChunkCount: this.chunks ? this.chunks.length : 1,
      activeStaticColliders: this.activeStaticColliders,
      totalStaticColliders: this.totalStaticColliders,
      changed: false,
    };
  }

  /** Zero-alloc update; toggles Rapier bodies only when crossing a 200m chunk border. */
  update(x: number, z: number, force = false): Readonly<ChunkActivationStats> {
    this.stats.changed = false;
    const chunks = this.chunks;
    if (chunks === null) {
      return this.stats;
    }

    const cx = chunkAxis(x, this.halfExtentM, this.chunkSizeM, this.gridCount);
    const cz = chunkAxis(z, this.halfExtentM, this.chunkSizeM, this.gridCount);
    if (!force && cx === this.lastCx && cz === this.lastCz) {
      return this.stats;
    }

    this.lastCx = cx;
    this.lastCz = cz;
    this.buildingDesired.fill(0);
    this.wallDesired.fill(0);
    this.curbDesired.fill(0);
    this.landmarkDesired.fill(0);

    const activeCount = fillActiveChunkIndices3x3(
      x,
      z,
      this.halfExtentM,
      this.chunkSizeM,
      this.gridCount,
      this.activeScratch,
    );
    this.activeChunkCount = activeCount;

    for (let i = 0; i < activeCount; i += 1) {
      const chunkIdx = this.activeScratch[i];
      if (chunkIdx === undefined) continue;
      const ch: CityChunkDef | undefined = chunks[chunkIdx];
      if (!ch) continue;
      for (let j = 0; j < ch.buildingIndices.length; j += 1) {
        const idx = ch.buildingIndices[j]!;
        if (idx < this.buildingDesired.length) this.buildingDesired[idx] = 1;
      }
      for (let j = 0; j < ch.wallIndices.length; j += 1) {
        const idx = ch.wallIndices[j]!;
        if (idx < this.wallDesired.length) this.wallDesired[idx] = 1;
      }
      for (let j = 0; j < ch.curbIndices.length; j += 1) {
        const idx = ch.curbIndices[j]!;
        if (idx < this.curbDesired.length) this.curbDesired[idx] = 1;
      }
      for (let j = 0; j < ch.landmarkIndices.length; j += 1) {
        const idx = ch.landmarkIndices[j]!;
        if (idx < this.landmarkDesired.length) this.landmarkDesired[idx] = 1;
      }
    }

    let enabledTotal = 0;
    enabledTotal += applyToggle(this.bodies.buildings, this.buildingDesired, this.buildingState);
    enabledTotal += applyToggle(this.bodies.walls, this.wallDesired, this.wallState, this.broken);
    enabledTotal += applyToggle(this.bodies.curbs, this.curbDesired, this.curbState);
    enabledTotal += applyToggleNullable(
      this.bodies.landmarks,
      this.landmarkDesired,
      this.landmarkState,
    );

    this.activeStaticColliders = enabledTotal;
    this.stats.cx = cx;
    this.stats.cz = cz;
    this.stats.activeChunkCount = activeCount;
    this.stats.activeStaticColliders = enabledTotal;
    this.stats.changed = true;
    return this.stats;
  }

  setBroken(i: number, broken: boolean) {
    this.broken[i] = Number(broken);
    const enabled = !broken && this.wallDesired[i] === 1;
    if (this.wallState[i] === Number(enabled)) return;
    this.wallState[i] = Number(enabled);
    this.bodies.walls[i]!.setEnabled(enabled);
    this.activeStaticColliders += enabled ? 1 : -1;
    this.stats.activeStaticColliders = this.activeStaticColliders;
  }

  /** Exposes active chunk indices (read-only scratch) for local pothole & road queries. */
  getActiveChunkIndices(): readonly number[] {
    return this.activeScratch;
  }
}

function applyToggle(
  bodies: readonly RAPIER.RigidBody[],
  desired: Uint8Array,
  state: Uint8Array,
  broken?: Uint8Array,
): number {
  let count = 0;
  for (let i = 0; i < bodies.length; i += 1) {
    const want = broken?.[i] ? 0 : (desired[i] ?? 0);
    if (want !== state[i]) {
      bodies[i]?.setEnabled(want === 1);
      state[i] = want;
    }
    if (want === 1) count += 1;
  }
  return count;
}

function applyToggleNullable(
  bodies: readonly (RAPIER.RigidBody | null)[],
  desired: Uint8Array,
  state: Uint8Array,
): number {
  let count = 0;
  for (let i = 0; i < bodies.length; i += 1) {
    const body = bodies[i];
    if (!body) continue;
    const want = desired[i] ?? 0;
    if (want !== state[i]) {
      body.setEnabled(want === 1);
      state[i] = want;
    }
    if (want === 1) count += 1;
  }
  return count;
}
