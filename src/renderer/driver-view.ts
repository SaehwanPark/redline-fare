import { Quaternion, Euler, type PerspectiveCamera, type Vector3 } from 'three';
import type { VehiclePreset } from '../shared/presets';
import { cockpitFov, type DriveView } from '../shared/drive-view';
import type { Cockpit } from './cockpit';
import type { BuiltWhiteboxScene } from './scene-builder';

export class DriverView {
  mode: DriveView = 'chase';
  fov: number = cockpitFov.default;
  cabin?: Cockpit;
  rear = false;
  private readonly behind = new Quaternion().setFromEuler(new Euler(-0.115, Math.PI, 0, 'YXZ'));
  private serial = 0;
  private inside = false;
  private factory?: typeof Cockpit;

  constructor(
    private readonly scene: BuiltWhiteboxScene,
    private preset: Readonly<VehiclePreset>,
  ) {}

  async select(mode: DriveView, fov = this.fov) {
    const id = ++this.serial;
    this.mode = mode;
    this.fov = fov;
    if (mode === 'cockpit' && !this.cabin) {
      try {
        const { Cockpit } = await import('./cockpit');
        if (this.serial !== id) return;
        this.factory = Cockpit;
        this.cabin = new Cockpit(this.preset);
        this.scene.scene.add(this.cabin.group);
      } catch (error) {
        if (this.serial === id) {
          this.mode = 'chase';
          throw error;
        }
      }
    }
  }

  changeCar(preset: Readonly<VehiclePreset>) {
    this.preset = preset;
    if (this.cabin) {
      this.display(false);
      this.cabin.dispose();
      delete this.cabin;
      if (this.mode === 'cockpit' && this.factory) {
        this.cabin = new this.factory(preset);
        this.scene.scene.add(this.cabin.group);
      }
    }
  }
  // Use one camera at a time. The lens clears the tail and wing, facing
  // along local +Z with no horizontal reflection or change of steering.
  lookBack(camera: PerspectiveCamera, body: Vector3, q: Quaternion) {
    camera.position
      .set(0, this.preset.halfHeightM + 0.34, this.preset.halfLengthM + 0.14)
      .applyQuaternion(q)
      .add(body);
    camera.quaternion.multiplyQuaternions(q, this.behind);
    camera.up.set(0, 1, 0).applyQuaternion(q);
  }
  display(driver: boolean) {
    const inside = driver && this.mode === 'cockpit' && !!this.cabin;
    if (inside !== this.inside) {
      this.inside = inside;
      const car = this.scene.vehicle;
      car.root.visible = !inside;
      for (const pivot of car.wheelPivots) pivot.visible = !inside;
      if (this.cabin) this.cabin.group.visible = inside;
    }
    return inside ? this.cabin : undefined;
  }
  dispose() {
    this.serial++;
    this.cabin?.dispose();
  }
}
