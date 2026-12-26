import { modelFor, readMedia } from '../../src/shared/vehicle-media';
import { parts } from '../../src/renderer/vehicle-parts';
import { decodeModel } from '../../src/renderer/vehicle-decoder';
import { sports, carId } from '../../src/shared/fleet';
import { mountainPreset } from '../../src/shared/mountain-cars';
import { legendPreset, legends } from '../../src/shared/circuit/legends';
import { trackBody } from '../../src/renderer/track-body';
import * as THREE from 'three/webgpu';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildVehicleMeshes, updateSignalLights } from '../../src/renderer/vehicle-rig';
import type { Disposable } from '../../src/renderer/mesh-batch';
import { VEHICLE_PRESETS, VEHICLE_PRESET_ORDER } from '../../src/shared/presets';

// Render one transparent UI atlas from the same coachwork and articulated
// wheels as the game. The selection screen never needs a second GPU context.
export async function studio(group: 'cars' | 'legends' | 'sports' = 'cars') {
  const recordCars = group !== 'cars';
  const presets =
    group === 'sports'
      ? sports.map(mountainPreset)
      : recordCars
        ? legends.map(legendPreset)
        : VEHICLE_PRESET_ORDER.map((id) => VEHICLE_PRESETS[id]);
  const width = 720,
    height = 320;
  const sheet = document.createElement('canvas');
  sheet.width = width;
  sheet.height = height * presets.length;
  const ctx = sheet.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  const renderer = new THREE.WebGPURenderer({ antialias: true, alpha: true, forceWebGL: true });
  renderer.setSize(width * 2, height * 2);
  renderer.setClearColor(0, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  await renderer.init();
  const generator = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const env = generator.fromScene(room, 0.035);
  const scene = new THREE.Scene();
  scene.environment = env.texture;
  scene.environmentIntensity = 0.62;
  const key = new THREE.DirectionalLight(0xffeee2, 2.45);
  key.position.set(-4, 6, 2);
  const rim = new THREE.DirectionalLight(0xa6e1ff, 3.6);
  rim.position.set(4, 3, -3);
  scene.add(key, rim, new THREE.HemisphereLight(0xdaf1ff, 0x536276, 1.08));
  const camera = new THREE.PerspectiveCamera(15, width / height, 0.1, 80);
  // The turntable is flat. There are no road triangles to receive the
  // circuit rig's projected shadow, but its paint and shadow map still apply.
  const floor = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  try {
    for (const [i, spec] of presets.entries()) {
      const id = carId(spec);
      const resources: Disposable[] = [];
      const car = buildVehicleMeshes(
        spec,
        resources,
        true,
        false,
        spec.track ? trackBody : undefined,
      );
      const media = modelFor(id);
      const art =
        media && recordCars
          ? parts(
              await decodeModel(await readMedia(media.shell, new AbortController().signal)),
              car,
              id,
            )
          : undefined;
      art?.attach();
      car.blobShadow.geometry = floor;
      scene.add(car.root, car.blobShadow, ...car.wheelPivots);
      const y = recordCars
        ? (car.wheelOffsets[0]!.y + car.wheelOffsets[2]!.y) / 2 + car.ghostCompression
        : -spec.halfHeightM + 0.08 - spec.suspension.restLengthM + 0.09;
      const staticLoad = (spec.massKg * 9.81) / (4 * spec.suspension.springRateNm);
      car.blobShadow.position.y =
        (art ? car.wheelOffsets[0]!.y + staticLoad : y) - spec.wheelRadiusM;
      car.wheelPivots.forEach((pivot, k) => {
        pivot.position.copy(car.wheelOffsets[k]!);
        pivot.position.y = art ? car.wheelOffsets[k]!.y + staticLoad : y;
        if (k < 2 && !recordCars) pivot.rotation.y = 0.14;
      });
      updateSignalLights(car, {
        brakingLightsOn: false,
        reverseLightsOn: false,
        hazardLightsOn: false,
        simTimeSec: 0,
      });
      const d = spec.halfLengthM / 2.15;
      if (spec.mountain) {
        camera.position.set(-8.35 * d, 1.72 * d, 5.55 * d);
        camera.lookAt(0, -0.19, 0);
      } else if (recordCars) {
        camera.position.set(-7.35 * d, 1.76 * d, 5.22 * d);
        camera.lookAt(0, 0, 0);
      } else {
        camera.position.set(-7.9 * d, 1.36 * d, 4.56 * d);
        camera.lookAt(0, -0.315, 0);
      }
      await renderer.compileAsync(scene, camera);
      renderer.render(scene, camera);
      ctx.drawImage(renderer.domElement, 0, i * height, width, height);
      const rgba = ctx.getImageData(0, i * height, width, height).data;
      let visible = 0;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (rgba[(y * width + x) * 4 + 3]! < 230) continue;
          visible++;
          if (!x || !y || x === width - 1 || y === height - 1)
            throw Error('Cropped vehicle preview ' + id);
        }
      }
      if (visible < width * height * 0.16) throw Error('Empty vehicle preview ' + id);
      art?.dispose();
      scene.remove(car.root, car.blobShadow, ...car.wheelPivots);
      for (const r of resources) r.dispose();
    }
    return sheet.toDataURL('image/webp', 0.94);
  } finally {
    floor.dispose();
    env.dispose();
    room.dispose();
    generator.dispose();
    renderer.dispose();
  }
}
