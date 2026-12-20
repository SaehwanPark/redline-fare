import type RAPIER from '@dimforge/rapier3d-compat';

// In Rapier 0.21 World.step also scans every body, collider and joint to map
// pieces created by soft-body tears. This rig creates rigid bodies through World
// and toggles them in place, so there is nothing to remap in a rigid-only step.
export function stepRigidWorld(world: RAPIER.World, events: RAPIER.EventQueue): void {
  if (world.softBodies.len() > 0) {
    world.step(events);
    return;
  }
  world.physicsPipeline.step(
    world.gravity,
    world.integrationParameters,
    world.islands,
    world.broadPhase,
    world.narrowPhase,
    world.bodies,
    world.colliders,
    world.softBodies,
    world.impulseJoints,
    world.multibodyJoints,
    world.ccdSolver,
    events,
  );
}
