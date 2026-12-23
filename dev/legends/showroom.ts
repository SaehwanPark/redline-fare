import { trackBody } from '../../src/renderer/track-body';
import * as THREE from 'three/webgpu';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildVehicleMeshes, updateSignalLights } from '../../src/renderer/vehicle-rig';
import type { Disposable } from '../../src/renderer/mesh-batch';
import { legendPreset, type Legend } from '../../src/shared/circuit/legends';

export async function showroom(model: Legend) {
  const spec = legendPreset(model);
  const renderer = new THREE.WebGPURenderer({ antialias: true, alpha: true, forceWebGL: true });
  renderer.setSize(1280, 640);
  renderer.setClearColor(0, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.09;
  await renderer.init();
  const generator = new THREE.PMREMGenerator(renderer),
    room = new RoomEnvironment(),
    env = generator.fromScene(room, 0.035);
  const scene = new THREE.Scene();
  scene.environment = env.texture;
  scene.environmentIntensity = 0.69;
  const key = new THREE.DirectionalLight(0xffeee2, 2.5);
  key.position.set(-4, 6, 2);
  const rim = new THREE.DirectionalLight(0xa6e1ff, 3.6);
  rim.position.set(4, 3, -3);
  scene.add(key, rim, new THREE.HemisphereLight(0xdaf1ff, 0x536276, 1.08));
  const resources: Disposable[] = [];
  const car = buildVehicleMeshes(spec, resources, true, false, trackBody);
  const floor = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  try {
    car.blobShadow.geometry = floor;
    scene.add(car.root, car.blobShadow, ...car.wheelPivots);
    const compression = (spec.massKg * 9.81 * 0.25) / spec.suspension.springRateNm;
    const ground =
      (car.wheelOffsets[0]!.y + car.wheelOffsets[2]!.y) / 2 + compression - spec.wheelRadiusM;
    const drop = (spec.track!.frontDropM + spec.track!.rearDropM) / 2;
    car.blobShadow.position.y = ground;
    car.wheelPivots.forEach((pivot, k) => {
      pivot.position.copy(car.wheelOffsets[k]!);
      pivot.position.y = ground + spec.wheelRadiusM;
    });
    updateSignalLights(car, {
      brakingLightsOn: false,
      reverseLightsOn: false,
      hazardLightsOn: false,
      simTimeSec: 0,
    });
    const bounds = new THREE.Box3();
    // Measure body width outside the door mirror stations, and report the
    // separate unfolded-mirror width instead of mixing the two conventions.
    let halfWidth = 0;
    car.bodyTiltGroup.traverseVisible((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      bounds.expandByObject(obj, true);
      const pos = obj.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        if (pos.getY(i) > 0.31 && Math.abs(pos.getZ(i) + 0.53) < 0.14) continue;
        halfWidth = Math.max(halfWidth, Math.abs(pos.getX(i)));
      }
    });
    const images: string[] = [];
    const cam = new THREE.OrthographicCamera(-2.95, 2.95, 1.475, -1.475, 0.1, 80);
    for (const [x, y, z] of [
      [0, 0, -10],
      [10, 0, 0],
      [0, 0, 10],
      [0, 10, 0],
      [-7, 2.35, 5],
      [7, 2, -5],
    ] as const) {
      cam.position.set(x, y, z);
      cam.up.set(-Number(y === 10), y === 10 ? 0 : 1, 0);
      cam.lookAt(0, 0, 0);
      await renderer.compileAsync(scene, cam);
      renderer.render(scene, cam);
      images.push(renderer.domElement.toDataURL('image/webp', 0.95));
    }
    return {
      images,
      length: bounds.max.z - bounds.min.z,
      width: 2 * halfWidth,
      mirrors: bounds.max.x - bounds.min.x,
      height: bounds.max.y - ground + drop,
      ...(drop ? { trackHeight: bounds.max.y - ground, drop } : {}),
      base: car.wheelPivots[2]!.position.z - car.wheelPivots[0]!.position.z,
    };
  } finally {
    for (const r of resources) r.dispose();
    floor.dispose();
    env.dispose();
    room.dispose();
    generator.dispose();
    renderer.dispose();
  }
}
