import * as THREE from 'three/webgpu';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { buildVehicleMeshes, updateSignalLights } from '../../../src/renderer/vehicle-rig';
import { mountainPreset } from '../../../src/shared/mountain-cars';
import type { Disposable } from '../../../src/renderer/mesh-batch';

type Vec = [number, number, number];
interface Contract {
  road: number[][];
  wheels: { center: Vec; radius: number; label: string }[];
  steer: number;
}
const shots = {
  profile: [-7.2, 0.18, 0],
  front: [-4.65, 1.28, -5.65],
  brake: [-3.72, 1.24, 6.4],
  crest: [2.93, 1.13, 6.65],
} as const;
function axes(root: THREE.Group, spec: Contract, coords: Vec[], disposables: Disposable[]) {
  const preset = mountainPreset('fr_coupe');
  const car = buildVehicleMeshes(preset, disposables, true);
  car.bodyMat.color.set(0x19679a);
  car.root.traverse((part) => {
    if (part instanceof THREE.Mesh && part.material.map?.isCanvasTexture) part.visible = false;
  });
  updateSignalLights(car, {
    brakingLightsOn: true,
    hazardLightsOn: false,
    reverseLightsOn: false,
    simTimeSec: 1,
  });
  root.add(car.root, ...car.wheelPivots);
  const ring = new THREE.TorusGeometry(spec.wheels[0]!.radius, 0.005, 10, 128);
  const line = new THREE.MeshBasicMaterial({ color: 0x38fcf9 });
  const roadY = spec.wheels[0]!.center[1] - spec.wheels[0]!.radius;
  for (const [i, xyz] of coords.entries()) {
    const pivot = car.wheelPivots[i]!;
    pivot.position.fromArray(xyz);
    pivot.name = 'Steer_' + spec.wheels[i]!.label;
    const halo = new THREE.Mesh(ring, line);
    halo.rotation.y = Math.PI / 2;
    halo.position.x = xyz[0] < 0 ? -0.136 : 0.136;
    pivot.add(halo);
    const marker = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.006, 0.09),
      new THREE.MeshBasicMaterial({ color: 0xffb52b }),
    );
    marker.position.set(xyz[0], roadY + 0.004, xyz[2]);
    root.add(marker);
  }
}
export async function display(guide: boolean, gl: boolean) {
  const spec: Contract = await (await fetch('/lab/contract.json')).json();
  const renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL: gl });
  renderer.setSize(1600, 1000);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.09;
  await renderer.init();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const env = pmrem.fromScene(room, 0.021);
  const scene = new THREE.Scene();
  scene.environment = env.texture;
  scene.environmentIntensity = 0.64;
  scene.background = new THREE.Color(0xb9c9d5);
  const sun = new THREE.DirectionalLight(0xfff2d7, 3.1);
  sun.position.set(4, 8, -4);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 0.1, far: 30 });
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.004;
  sun.shadow.bias = -0.00015;
  const rim = new THREE.DirectionalLight(0xc5e4ff, 2.7);
  rim.position.set(-5, 3, 4);
  scene.add(sun, rim, new THREE.HemisphereLight(0xe0eeff, 0x49525a, 1.16));
  const camera = new THREE.PerspectiveCamera(30, 1.6, 0.05, 120);
  const carrier = new THREE.Group();
  const grade = spec.road[4]![1]!;
  const slope = Math.atan2(spec.road[5]![1]! - spec.road[3]![1]!, 8);
  const ride = spec.wheels[0]!.radius - spec.wheels[0]!.center[1];
  const supports: Disposable[] = [];
  scene.add(carrier);
  const loader = new GLTFLoader();
  if (guide) {
    axes(carrier, spec, await (await fetch('/lab/guide.json')).json(), supports);
    const road = new THREE.Mesh(
      new THREE.BoxGeometry(12, 0.08, 32),
      new THREE.MeshStandardMaterial({ color: 0x5a6269 }),
    );
    road.rotation.x = slope;
    road.position.y = -ride - 0.04;
    scene.add(road);
  } else {
    const [car, road] = await Promise.all(
      ['coupe', 'grade'].map((id) => loader.loadAsync('/lab/' + id + '.glb')),
    );
    carrier.add(car!.scene);
    road!.scene.position.set(0, -ride - grade, 16);
    scene.add(road!.scene);
  }
  carrier.rotation.x = slope;
  scene.traverse((node) => {
    if (node instanceof THREE.Mesh) {
      node.castShadow = true;
      node.receiveShadow = true;
    }
  });
  const result: Record<string, string> = {};
  const frame = document.createElement('canvas');
  frame.width = 1600;
  frame.height = 1000;
  const context = frame.getContext('2d')!;
  try {
    for (const [name, position] of Object.entries(shots)) {
      const brake = name === 'brake' || name === 'crest';
      for (const suffix of ['FL', 'FR']) {
        const steer = carrier.getObjectByName('Steer_' + suffix);
        if (!steer) throw Error('missing steering pivot');
        steer.rotation.y =
          ((name === 'front' ? 1 : name === 'brake' ? -1 : 0) * spec.steer * Math.PI) / 180;
      }
      carrier.traverse((n) => {
        if (n instanceof THREE.Mesh && n.material.name === 'Stop')
          n.material.emissiveIntensity = brake ? 5 : 0.21;
      });
      camera.position.fromArray(position);
      camera.lookAt(0, -0.305, 0);
      await renderer.compileAsync(scene, camera);
      renderer.render(scene, camera);
      context.drawImage(renderer.domElement, 0, 0);
      result[name] = frame.toDataURL('image/jpeg', 0.97).split(',')[1]!;
    }
    return { result, gpu: renderer.coordinateSystem === THREE.WebGPUCoordinateSystem };
  } finally {
    for (const item of supports) item.dispose();
    scene.traverse((n) => {
      if (n instanceof THREE.Mesh) {
        n.geometry.dispose();
        for (const m of [n.material].flat()) m.dispose();
      }
    });
    sun.shadow.dispose();
    env.dispose();
    pmrem.dispose();
    room.dispose();
    renderer.dispose();
  }
}
