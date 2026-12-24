import * as THREE from 'three';
import { uniform } from 'three/tsl';
import type { RivalView } from './circuit-opponent';
import type { RearReflection } from './circuit-asphalt';
import { CircuitContact } from './circuit-contact';
import { dippedBeam } from './light-pools';

// Only two cars run here. Keep a single projected light for the rival, with
// the dipped cutoff parallel to the actual grade under the car.
export class HarunaLamps {
  readonly front = uniform(0);
  readonly beam = dippedBeam();
  private readonly contact = new CircuitContact();
  private readonly surface = new THREE.Quaternion();
  private readonly foot = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    scene.add(this.beam, this.beam.target);
  }

  update(
    rival: RivalView,
    root: THREE.Group,
    distance: number,
    playerS: number,
    glow: number,
    rear?: RearReflection,
  ) {
    const { state, spec, loc } = rival;
    const beam = this.beam;
    // Adjacent arms of a hairpin can be only metres apart in world space.
    // Fade the spill on the far arm instead of lighting through the bank.
    const separation = Math.abs(playerS - loc.s);
    const strength = Math.max(
      0,
      Math.min(1, (126 - distance) / 27, (distance * 1.3 + 24 - separation) / 16),
    );
    this.front.value = glow * 3.4;
    beam.intensity = 29 * glow ** 3 * strength;
    this.contact.align(this.surface, root.quaternion, loc);
    this.foot.copy(root.position);
    this.foot.y -= loc.height;
    rear?.update(
      this.foot,
      this.surface,
      2 * spec.halfWidthM,
      2 * spec.halfLengthM,
      glow,
      state.brakingLightsOn,
    );
    beam.position
      .set(0, 0.18, -spec.halfLengthM)
      .applyQuaternion(root.quaternion)
      .add(root.position);
    beam.shadow.camera.up.set(0, 1, 0).applyQuaternion(this.surface);
    beam.target.position.set(0, -0.62, -29).applyQuaternion(this.surface).add(root.position);
  }
  dispose() {
    this.beam.removeFromParent();
    this.beam.target.removeFromParent();
    this.beam.map?.dispose();
    this.beam.dispose();
  }
}
