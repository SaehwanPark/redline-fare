import * as T from 'three';
import type { CircuitOpponent } from '../../../src/renderer/circuit-opponent';
import type { BuiltVehicleMeshes } from '../../../src/renderer/vehicle-rig';

// World-space positions, physical tyre contacts and body lean.
export function rig(scene: T.Scene, rival: CircuitOpponent, model: BuiltVehicleMeshes) {
  const shell = rival['chassis'];
  const group = new T.Group();
  group.add(model.root, ...model.wheelPivots, model.tyreShadows);
  scene.add(group);
  return {
    pose() {
      group.visible = shell.visible;
      if (!group.visible) return;
      const { state: v, loc } = rival.car;
      model.root.position.copy(shell.position);
      model.root.quaternion.copy(shell.quaternion);
      model.bodyTiltGroup.rotation.set(
        v.weightTransfer.visualPitchRad,
        0,
        v.weightTransfer.visualRollRad,
      );
      if (v.tick === 0) model.circuitShadow!.update(model.blobShadow, model.root, loc, true);
      model.positionWheels(v.wheels, v.tick === 0);
    },
    dispose() {
      group.removeFromParent();
    },
  };
}
