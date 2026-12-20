import { Box3, Ray, Vector3 } from 'three';
import type { CitySimulation } from '../../src/core';
import { ChaseCameraRig } from '../../src/renderer/camera-rig';
import { yawFromQuat } from '../../src/shared';

/** Project the guide and test the line of sight to each marker against
 * a conservative car-sized box. Street and HUD overlap still require frames. */
export function installCameraProbe() {
  let camera: ChaseCameraRig['camera'];
  const update = ChaseCameraRig.prototype.update;
  ChaseCameraRig.prototype.update = function (...args) {
    camera = this.camera;
    return update.apply(this, args);
  };
  return (city: CitySimulation) => {
    const v = city.getVehicleSnapshot();
    const p = city.sim.getPreset();
    const center = new Vector3(v.position.x, v.position.y, v.position.z);
    const yAxis = new Vector3(0, 1, 0);
    const angle = -yawFromQuat(v.rotation);
    const eye = camera.position.clone().sub(center).applyAxisAngle(yAxis, angle);
    const car = new Box3(
      new Vector3(-p.halfWidthM, -p.halfHeightM, -p.halfLengthM),
      new Vector3(p.halfWidthM, p.halfHeightM, p.halfLengthM),
    );
    function status(x: number, z: number) {
      const point = new Vector3(x, 0.055, z);
      const screen = point.clone().project(camera);
      if (Math.max(Math.abs(screen.x), Math.abs(screen.y), Math.abs(screen.z)) > 1)
        return 'outside';
      const dir = point.sub(center).applyAxisAngle(yAxis, angle).sub(eye);
      const ray = new Ray(eye, dir.clone().normalize());
      const hit = ray.intersectBox(car, new Vector3());
      if (hit && hit.distanceTo(eye) < dir.length()) return 'car';
      return 'clear';
    }
    const markers = city.navigation.getGuidePoints().flatMap((point) => {
      const distance = Math.hypot(point.x - center.x, point.z - center.z);
      if (distance < 7 || distance > 48) return [];
      const corner = Math.cos(point.yawRad + angle) < 0.85;
      return [
        {
          distance,
          x: point.x,
          z: point.z,
          braking: point.brakingHint,
          corner,
          status: status(point.x, point.z),
        },
      ];
    });
    const stop = city.getCurbZoneVisual();
    const curb =
      stop.active && Math.hypot(stop.x - center.x, stop.z - center.z) < 48
        ? status(stop.x, stop.z)
        : null;
    const roof = center
      .clone()
      .add(new Vector3(0, p.halfHeightM, 0))
      .project(camera);
    return { fov: camera.fov, roofY: 360 * (1 - roof.y), markers, curb };
  };
}
