import { TIME_STAGE_META } from '../../src/shared/time-cycle';
import { updateSignalLights } from '../../src/renderer/vehicle-rig';
import type { RendererController } from '../../src/renderer/renderer-controller';
import type { VehicleSnapshot } from '../../src/shared/types';
import { ChaseCameraRig } from '../../src/renderer/camera-rig';

// Run after the screenshot and the last simulation tick. Exercise the
// live scene objects and moving inputs without new Three.js submissions.
export function steadyProbe(get: () => RendererController, v: () => Readonly<VehicleSnapshot>) {
  const original = ChaseCameraRig.prototype.update;
  const readings = Float64Array.from(Object.values(TIME_STAGE_META), (s) => s.clockStartHour);
  return (part: string, count: number) => {
    ChaseCameraRig.prototype.update = original;
    const active = get(),
      vehicle = v(),
      rig = active['cameraRig'];
    const built = active['built'],
      light = active['sunlight'];
    const reflections = active['cityOverlays']!.reflections;
    const walker = active['cityOverlays']!['passenger']!;
    const zone = walker['zone']!;
    // The 1.33.0 control has the same colour update without clock geometry.
    const hall: {
      update?: (glow: number, hour: number) => void;
      setNightGlow?: (glow: number) => void;
    } = active['cityOverlays']!['builtLandmarks']!;
    const lightHall = hall?.update ?? hall?.setNightGlow;
    if (!zone?.active || !walker['current']) throw Error('Expected an active sidewalk passenger');
    const pos = active['interpPos'].clone(),
      rot = active['interpQuat'];
    const look = pos.clone(),
      eye = pos.clone();
    let result = 0;
    for (let i = 0; i < count; i++) {
      const t = i / 60;
      const x = vehicle.position.x + 10 * Math.sin(t);
      const z = vehicle.position.z + 6 * Math.cos(t * 0.7);
      pos.set(x, vehicle.position.y, z);
      if (part === 'arm') {
        eye.set(x + 1, 3, z + 8);
        result += built.clearance.resolve(pos, eye, look, 1 / 60).z;
      } else if (part === 'chase' || part === 'hood') {
        rig.update(vehicle, pos, rot, 1 / 60, 0, part === 'hood');
        result += rig.camera.position.z;
      } else if (part === 'passenger') {
        walker.update(zone, x, z, t, 0.85);
        result += walker['palm'].rotation.z;
      } else if (part === 'sun') {
        active['shadow'].follow(built.sunLight, light, x, 0, z);
        result += built.sunLight.position.x;
      } else if (part === 'lamps') {
        updateSignalLights(built.vehicle, vehicle, 0.5 + 0.5 * Math.cos(t));
        result += built.vehicle.brakeMat.emissiveIntensity;
      } else if (part === 'reflections') {
        reflections!.update(x, z, 0.5, vehicle.poles);
        result += pos.x;
      } else if (part === 'hall' || part === 'hands') {
        const hour = readings[part === 'hands' ? i % readings.length : 0]!;
        if (!lightHall) throw Error('Missing landmark batch');
        lightHall(0.5 + 0.5 * Math.cos(t), hour);
        result += hour + x;
      } else if (part === 'sky') {
        active['sky']!.update('late_night', 0.1, active['currentSkyColor'], light, rig.camera);
        result += built.scene.environmentIntensity;
      } else if (part === 'control') result += x + z;
      else throw Error('Unknown study');
    }
    return result;
  };
}
declare global {
  interface Window {
    artSteady: ReturnType<typeof steadyProbe>;
  }
}
