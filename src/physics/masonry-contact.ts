import type RAPIER from '@dimforge/rapier3d-compat';
import { FIXED_DT, MAX_PHYSICS_SPEED_MS, type Vec3 } from '../shared/types';
import type { WallDef } from '../shared/world-layout';

// At the city speed limit the bumper can move farther than the thickness
// of the parapet in one tick. Predict one tick plus room for body rotation.
const lookAhead = MAX_PHYSICS_SPEED_MS * FIXED_DT + 0.06;
const reach = 3 + lookAhead; // 3 m encloses the corners of all eight cars.

export class MasonryContact {
  private readonly panels;
  private predicting = false;
  private readonly iterations;
  private readonly distance;

  constructor(walls: readonly WallDef[], world: RAPIER.World) {
    this.iterations = world.integrationParameters.numInternalPgsIterations;
    this.distance = world.integrationParameters.normalizedPredictionDistance;
    this.panels = walls
      .filter((w) => w.fixture === 'quay' || w.fixture === 'masonry')
      .map((w) => ({
        x: w.centerX,
        z: w.centerZ,
        c: Math.cos(w.yawRad),
        s: Math.sin(w.yawRad),
        width: w.halfWidthX + reach,
        length: w.halfLengthZ + reach,
      }));
  }

  private near(p: Readonly<Vec3>) {
    for (let i = 0; i < this.panels.length; i++) {
      const w = this.panels[i]!;
      const x = p.x - w.x,
        z = p.z - w.z;
      if (Math.abs(x * w.c - z * w.s) < w.width && Math.abs(x * w.s + z * w.c) < w.length)
        return true;
    }
    return false;
  }

  update(p: Readonly<Vec3>, body: RAPIER.RigidBody, world: RAPIER.World) {
    const near = this.near(p);
    if (near === this.predicting) return;
    this.predicting = near;
    body.setSoftCcdPrediction(near ? lookAhead : 0);
    // The default 20 mm margin can deliver a glancing impulse one tick
    // early. Solve the tighter constraint in the same 120 Hz step.
    world.integrationParameters.normalizedPredictionDistance = near ? 0.001 : this.distance;
    world.integrationParameters.numInternalPgsIterations = near ? 3 : this.iterations;
  }
}
