import RAPIER from '@dimforge/rapier3d-compat';
import { circuitTiles } from '../shared/circuit/ribbon';
import { TrackPosition, type Track } from '../shared/circuit/track';
import type { SurfaceTag, Vec3 } from '../shared/types';
import type { ChunkActivationStats } from './chunk-collider-manager';

export class CircuitTerrain {
  readonly stats: ChunkActivationStats;
  private readonly tiles: { x: number; z: number; body: RAPIER.RigidBody }[] = [];
  private readonly regions: ChunkActivationStats[];
  private readonly wheel: TrackPosition;
  readonly center: TrackPosition;
  constructor(
    world: RAPIER.World,
    track: Track,
    register: (handle: number, kind: 'ground' | 'wall') => void,
    shared?: CircuitTerrain,
  ) {
    this.center = new TrackPosition(track, 0);
    this.wheel = new TrackPosition(track, 0);
    this.regions = shared?.regions ?? [];
    if (shared) this.tiles = shared.tiles;
    else
      for (const tile of circuitTiles(track)) {
        const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
        for (const strip of [tile.floor, tile.wall]) {
          const wall = strip === tile.wall;
          // The two rail faces have opposite winding. Share exact duplicate
          // vertices and constrain internal edge normals on both sides, or
          // a grazing chassis can hit a triangle seam as if it were a post.
          const col = world.createCollider(
            RAPIER.ColliderDesc.trimesh(
              new Float32Array(strip.xyz),
              new Uint32Array(strip.indices),
              wall ? RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES_TWO_SIDED : undefined,
            )
              .setFriction(wall ? 0.18 : 0.6)
              .setRestitution(0.03),
            body,
          );
          register(col.handle, wall ? 'wall' : 'ground');
        }
        this.tiles.push({ x: tile.x, z: tile.z, body });
      }
    this.stats = {
      cx: Infinity,
      cz: Infinity,
      activeChunkCount: 0,
      totalChunkCount: this.tiles.length,
      activeStaticColliders: 0,
      totalStaticColliders: this.tiles.length * 2,
      changed: false,
    };
    this.regions.push(this.stats);
  }
  update(x: number, z: number) {
    const cx = Math.floor(x / 200),
      cz = Math.floor(z / 200),
      s = this.stats;
    s.changed = cx !== s.cx || cz !== s.cz;
    if (s.changed) {
      s.cx = cx;
      s.cz = cz;
      s.activeChunkCount = 0;
      for (let i = 0; i < this.tiles.length; i++) {
        const t = this.tiles[i]!;
        let on = false;
        for (let j = 0; j < this.regions.length; j++) {
          const region = this.regions[j]!;
          if (Math.abs(region.cx - t.x) <= 1 && Math.abs(region.cz - t.z) <= 1) {
            on = true;
            break;
          }
        }
        if (on) s.activeChunkCount++;
        if (t.body.isEnabled() !== on) t.body.setEnabled(on);
      }
      for (let i = 0; i < this.regions.length; i++) {
        this.regions[i]!.activeChunkCount = s.activeChunkCount;
        this.regions[i]!.activeStaticColliders = s.activeChunkCount * 2;
      }
    }
    return s;
  }
  surface(pos: Vec3): SurfaceTag {
    const w = this.wheel.update(pos, this.center.index);
    const beyond = Math.abs(w.lateral) - w.width;
    const p = w.track.points[w.index]!;
    if (beyond <= 0) return p.concrete ? 'concrete' : 'asphalt';
    if (p.kerb && beyond <= 0.85) return 'kerb';
    return 'grass';
  }
}
