import * as T from 'three/webgpu';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildVehicleMeshes, updateSignalLights } from '../../../src/renderer/vehicle-rig';
import { parts } from '../../../src/renderer/vehicle-parts';
import { decodeModel } from '../../../src/renderer/vehicle-decoder';
import type { Disposable } from '../../../src/renderer/mesh-batch';
import type { CarId } from '../../../src/shared/fleet';
import { mountainPreset } from '../../../src/shared/mountain-cars';
import { wheelRadius } from '../../../src/shared/presets';

export type View = 'front' | 'side' | 'back' | 'brake' | 'stripe' | 'nose' | 'outline' | 'turn';
const angles: Record<View, [number, number]> = {
  front: [-139, 11],
  side: [-90, 0],
  back: [36, 12],
  brake: [0, 6],
  stripe: [-64, 17],
  nose: [180, 4],
  outline: [-90, 0],
  turn: [-125, 6],
};

export async function studio(id: CarId, file: string, gl: boolean) {
  const p = mountainPreset(id);
  const renderer = new T.WebGPURenderer({ antialias: true, forceWebGL: gl, alpha: true });
  renderer.setSize(1440, 900);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  await renderer.init();
  const scene = new T.Scene();
  const room = new RoomEnvironment();
  const pmrem = new T.PMREMGenerator(renderer);
  const env = pmrem.fromScene(room, 0.026);
  scene.environment = env.texture;
  scene.environmentIntensity = 0.65;
  const key = new T.DirectionalLight(0xfff8eb, 3.2);
  key.position.set(-3.5, 7, -3.4);
  key.castShadow = true;
  Object.assign(key.shadow.camera, {
    left: -3.4,
    right: 3.4,
    top: 3.4,
    bottom: -3.4,
    near: 0.1,
    far: 22,
  });
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.00018;
  key.shadow.normalBias = 0.003;
  const kicker = new T.DirectionalLight(0xdcf0ff, 2.27);
  kicker.position.set(3, 4, 5);
  const floor = new T.Mesh(
    new T.PlaneGeometry(80, 80).rotateX(-Math.PI / 2),
    new T.MeshStandardMaterial({ color: 0x889097, roughness: 0.78 }),
  );
  floor.receiveShadow = true;
  scene.add(floor, key, kicker, new T.HemisphereLight(0xfffcf3, 0x746d69, 1.42));
  const stage = new T.Group();
  const owned: Disposable[] = [];
  const vehicle = buildVehicleMeshes(p, owned, true);
  const { wheelPivots, bodyMat, glassMat, plateMesh } = vehicle;
  const map = plateMesh.material.map;
  plateMesh.material.map = null;
  plateMesh.material.color.setHex(0xb1b1b1);
  bodyMat.color.setHex(0x939393);
  glassMat.color.setHex(0x22262b);
  vehicle.headMat.emissiveIntensity = 0;
  const compression = (p.massKg * 9.81) / (4 * p.suspension.springRateNm);
  for (const [i, pivot] of wheelPivots.entries()) {
    pivot.position.copy(vehicle.wheelOffsets[i]!);
    pivot.position.y += compression;
  }
  const ride = wheelRadius(p, 0) - wheelPivots[0]!.position.y;
  stage.position.y = ride;
  stage.add(vehicle.root, ...wheelPivots);
  scene.add(stage);
  const pack = file
    ? parts(await decodeModel(await (await fetch(file)).arrayBuffer()), vehicle, id, false)
    : undefined;
  pack?.attach();
  stage.traverse((o) => {
    if (o instanceof T.Mesh) o.castShadow = o.receiveShadow = true;
  });
  const mask = new T.MeshBasicMaterial({ color: 0x070707 });
  const ground = new T.Color(0xb4bdc5);
  const clear = new T.Color(0xffffff);
  const center = new T.Vector3(0, 0.68, 0);
  const camera = new T.PerspectiveCamera(23, 1.6, 0.06, 120);
  const ortho = new T.OrthographicCamera(-3, 3, 1.5, -1.5, 0.05, 100);
  const capture = document.createElement('canvas');
  const ctx = capture.getContext('2d')!;
  const materials = new Map<T.Mesh, T.Material | T.Material[]>();
  stage.traverse((o) => {
    if (o instanceof T.Mesh) materials.set(o, o.material);
  });
  const stripe = new T.MeshPhysicalMaterial({
    color: 0x111314,
    metalness: 0.7,
    roughness: 0.16,
    clearcoat: 1,
  });
  async function draw(
    view: View,
    pose?: [number, number],
    cover = false,
    silhouette = false,
    lift = 0,
  ) {
    for (const name of ['Lift_L', 'Lift_R']) {
      const arm = vehicle.bodyTiltGroup.getObjectByName(name);
      if (arm) arm.rotation.x = lift * arm.userData.openRadians;
    }
    vehicle.headMat.emissiveIntensity = lift * 2.5;
    const a = pose ?? angles[view];
    const yaw = (a[0] * Math.PI) / 180,
      elevation = (a[1] * Math.PI) / 180;
    const black = view === 'outline' || silhouette;
    const flat = pose !== undefined || view === 'side' || view === 'outline';
    const cam = flat ? ortho : camera;
    let d = flat ? 8 : view === 'brake' || view === 'nose' ? 4.94 : 8.44;
    if (view === 'stripe') d = 8.9;
    if (!pose && flat) {
      ortho.top = 1.875;
      ortho.bottom = -1.875;
    } else {
      ortho.top = 1.5;
      ortho.bottom = -1.5;
    }
    renderer.setSize(pose ? 1200 : 1440, pose ? 600 : 900);
    cam.position
      .set(
        Math.sin(yaw) * Math.cos(elevation),
        Math.sin(elevation),
        Math.cos(yaw) * Math.cos(elevation),
      )
      .multiplyScalar(d)
      .add(center);
    cam.lookAt(center);
    cam.updateProjectionMatrix();
    scene.background = black || pose ? clear : ground;
    floor.visible = !black && !pose;
    for (const [mesh, material] of materials) {
      const light =
        material === vehicle.brakeMat ||
        material === vehicle.hazardMat ||
        material === vehicle.reverseMat ||
        ['Marker', 'LensShell'].includes((material as T.Material).name);
      mesh.material = black
        ? mask
        : cover && light
          ? bodyMat
          : view === 'stripe' && material === bodyMat
            ? stripe
            : material;
    }
    for (let i = 0; i < 2; i++)
      wheelPivots[i]!.rotation.y =
        view === 'turn' ? (p.assist.lowSpeedMaxSteerDeg * Math.PI) / 180 : 0;
    updateSignalLights(vehicle, {
      brakingLightsOn: view === 'brake',
      reverseLightsOn: false,
      hazardLightsOn: false,
      simTimeSec: 0,
    });
    await renderer.compileAsync(scene, cam);
    renderer.render(scene, cam);
    const source = renderer.domElement;
    capture.width = source.width;
    capture.height = source.height;
    ctx.drawImage(source, 0, 0);
    for (const [mesh, material] of materials) mesh.material = material;
    return capture.toDataURL(pose ? 'image/png' : 'image/jpeg', 0.96).split(',')[1]!;
  }
  function dispose() {
    pack?.dispose();
    for (const item of owned) item.dispose();
    map?.dispose();
    floor.geometry.dispose();
    floor.material.dispose();
    mask.dispose();
    stripe.dispose();
    room.dispose();
    env.dispose();
    pmrem.dispose();
    key.shadow.dispose();
    renderer.dispose();
  }
  return { draw, dispose };
}
