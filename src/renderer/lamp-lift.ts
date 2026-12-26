import type { Object3D } from 'three';

// Run the mechanism from the switch. The interpolated night glow can stay
// dim at dawn, but a housing cannot park partway through its stroke.
export function lampLift(body: Object3D, required: boolean) {
  const left = body.getObjectByName('Lift_L');
  const right = body.getObjectByName('Lift_R');
  if (!required && !left && !right) return;
  const angle: unknown = left?.userData.openRadians;
  if (
    !left ||
    !right ||
    left.parent !== right.parent ||
    !left.getObjectByName('Head_L') ||
    !right.getObjectByName('Head_R') ||
    typeof angle !== 'number' ||
    !(angle > 0 && angle <= Math.PI / 2) ||
    angle !== right.userData.openRadians
  )
    throw Error('Invalid headlamp assembly');

  let travel: number | undefined;
  return (on: boolean, seconds: number) => {
    // A late attachment or a car change inherits the current light setting.
    if (travel === undefined) travel = on ? 1 : 0;
    else if (seconds > 0)
      travel = Math.min(1, Math.max(0, travel + (on ? seconds : -seconds) / 0.38));
    const pitch = angle * travel * travel * (3 - 2 * travel);
    left.rotation.x = right.rotation.x = pitch;
  };
}
