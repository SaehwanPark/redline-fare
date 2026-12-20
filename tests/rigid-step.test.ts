import RAPIER from '@dimforge/rapier3d-compat';
import { expect, it } from 'vitest';
import { ensureRapierReady } from '../src/physics';
import { stepRigidWorld } from '../src/physics/rigid-step';
import { FIXED_DT } from '../src/shared';

function dropTest(step: typeof stepRigidWorld) {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const events = new RAPIER.EventQueue(true);
  try {
    world.timestep = FIXED_DT;
    const ground = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    world.createCollider(RAPIER.ColliderDesc.cuboid(8, 0.1, 8), ground);
    const ball = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 2, 0).setCcdEnabled(true),
    );
    world.createCollider(
      RAPIER.ColliderDesc.ball(0.3)
        .setRestitution(0.4)
        .setActiveEvents(
          RAPIER.ActiveEvents.COLLISION_EVENTS | RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS,
        ),
      ball,
    );
    const contacts: number[][] = [];
    const forces: number[][] = [];
    const poses: number[] = [];
    for (let i = 0; i < 240; i++) {
      if (i === 180) ground.setEnabled(false);
      step(world, events);
      events.drainCollisionEvents((_a, _b, started) => contacts.push([i, Number(started)]));
      events.drainContactForceEvents((event) => forces.push([i, event.totalForceMagnitude()]));
      poses.push(ball.translation().y, ball.linvel().y);
    }
    return {
      contacts,
      forces,
      poses,
      bodies: world.bodies.len(),
      colliders: world.colliders.len(),
    };
  } finally {
    events.free();
    world.free();
  }
}

it('matches World.step for rigid-body motion, contact events and collider deactivation', async () => {
  await ensureRapierReady();
  const reference = dropTest((world, events) => world.step(events));
  expect(reference.contacts.length).toBeGreaterThan(1);
  expect(reference.forces.length).toBeGreaterThan(0);
  expect(dropTest(stepRigidWorld)).toEqual(reference);
});
