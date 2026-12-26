import * as T from 'three';
import type { VehicleSnapshot } from '../shared/types';
import type { VehiclePreset } from '../shared/presets';
import { cabinLayout } from './cabin-layout';
import { cabinShell } from './cabin-shell';
import { steeringWheel } from './cabin-wheel';
import { CabinDials } from './cabin-dials';

// One baked key light through the windshield, with separate live illumination
// for the instruments. Cockpit parts never enter reflections or shadow passes.
function leather(g: T.BufferGeometry) {
  const color = g.getAttribute('color'),
    n = g.getAttribute('normal');
  for (let i = 0; i < n.count; i++) {
    const light = 0.43 + 0.83 * Math.max(0, 0.25 * n.getX(i) + 0.85 * n.getY(i) + 0.46 * n.getZ(i));
    color.setXYZ(i, light * color.getX(i), light * color.getY(i), light * color.getZ(i));
  }
  return g;
}

export class Cockpit {
  readonly group = new T.Group();
  readonly layout;
  readonly dials;
  readonly wheel;
  readonly shell;
  private authoredWheel?: T.Object3D;
  private readonly pitch = new T.Euler(0, 0, 0, 'YXZ');
  private readonly look = new T.Quaternion();
  private readonly upholstery = new T.MeshBasicMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    toneMapped: false,
    fog: false,
  });
  constructor(preset: Readonly<VehiclePreset>) {
    const layout = (this.layout = cabinLayout(preset));
    this.shell = new T.Mesh(leather(cabinShell(layout)), this.upholstery);
    this.wheel = new T.Mesh(leather(steeringWheel(layout)), this.upholstery);
    this.wheel.position.set(0, -layout.drop, -0.405);
    this.wheel.rotation.x = -0.285;
    this.dials = new CabinDials(layout, preset.drivetrain.maxRpm);
    this.group.add(this.shell, this.wheel, this.dials.mesh);
    this.group.visible = false;
  }
  // A single assembly moves between the exterior and driver at the
  // authored eye. The live dials remain attached across either transition.
  useModel(cabin: T.Object3D, wheel: T.Object3D) {
    this.group.add(cabin);
    this.shell.visible = this.wheel.visible = false;
    this.authoredWheel = wheel;
    const dialMount = cabin.getObjectByName('DialMount');
    if (dialMount) {
      this.dials.mesh.position.copy(dialMount.position);
      this.dials.mesh.scale.setScalar(0.84);
    }
  }
  useStock() {
    delete this.authoredWheel;
    this.dials.mesh.position.set(0, -0.292, -0.566);
    this.dials.mesh.scale.setScalar(1);
    this.shell.visible = this.wheel.visible = true;
  }
  update(
    camera: T.PerspectiveCamera,
    v: Readonly<VehicleSnapshot>,
    pos: T.Vector3,
    q: T.Quaternion,
    night: number,
  ) {
    const { x, y, z, ratio } = this.layout;
    this.group.position.set(x, y, z).applyQuaternion(q).add(pos);
    this.group.quaternion.copy(q);
    // Keep the eye fixed even during a spin. Freelook rotates around the
    // head, never around the centre of the vehicle.
    camera.position.copy(this.group.position);
    this.look.setFromEuler(this.pitch.set(-0.123 + v.freelookPitch, v.freelookYaw, 0));
    camera.quaternion.multiplyQuaternions(q, this.look);
    camera.up.set(0, 1, 0).applyQuaternion(q);
    (this.authoredWheel ?? this.wheel).rotation.z = v.steeringAngleRad * ratio;
    this.upholstery.color.setRGB(1 - 0.79 * night, 1 - 0.75 * night, 1 - 0.67 * night);
    this.dials.update(v, night);
  }
  dispose() {
    this.group.removeFromParent();
    this.shell.geometry.dispose();
    this.wheel.geometry.dispose();
    this.upholstery.dispose();
    this.dials.dispose();
  }
}
