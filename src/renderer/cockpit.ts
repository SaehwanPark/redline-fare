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
    this.wheel.position.set(0, -0.344, -0.405);
    this.wheel.rotation.x = -0.285;
    this.dials = new CabinDials(
      layout.accent,
      preset.track ? 400 : preset.mountain ? 320 : 240,
      preset.drivetrain.maxRpm,
      !!preset.track?.electric,
    );
    this.group.add(this.shell, this.wheel, this.dials.mesh);
    this.group.visible = false;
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
    this.wheel.rotation.z = v.steeringAngleRad * ratio;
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
