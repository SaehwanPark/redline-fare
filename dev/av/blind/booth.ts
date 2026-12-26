import * as THREE from 'three/webgpu';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { HeadlessSimulation } from '../../../src/core/simulation';
import { mountainPreset } from '../../../src/shared/mountain-cars';
import { carId, type CarId } from '../../../src/shared/fleet';
import { circuitLayout } from '../../../src/shared/circuit/track';
import { DriveSound } from '../../../src/audio/drive-sound';
import { buildVehicleMeshes, updateSignalLights } from '../../../src/renderer/vehicle-rig';
import type { Disposable } from '../../../src/renderer/mesh-batch';
import { trackBody } from '../../../src/renderer/track-body';
import { straight } from '../../legends/straight';
import { makeInput } from '../../headless/scenarios';

async function sound(id: CarId) {
  const preset = mountainPreset(id);
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(straight(), 10),
    presetId: preset.id,
    drivingMode: 'Sport',
    seed: 731,
  });
  try {
    sim.loadPreset(preset, true);
    const ctx = new OfflineAudioContext(2, 3 * 48000, 48000);
    const drive = ctx.createGain();
    drive.connect(ctx.destination);
    const engine = new DriveSound(ctx, drive, ctx.createGain(), preset.track?.model);
    const input = makeInput(0, 0, 0, 0, false);
    const v = sim.getSnapshot();
    const trace: number[][] = [];
    for (let k = 0; k < 180; k++) {
      input.throttle = k < 15 ? 0 : k < 57 ? 0.45 : k < 122 || k >= 146 ? 1 : 0;
      sim.step(input);
      sim.step(input);
      engine.update(v, k / 60);
      trace.push([v.tick, v.gear, v.speedKmh, v.engineRpm, v.engineLoad, input.throttle]);
    }
    if (carId(sim.getPreset()) !== id || v.totalCollisions || v.speedKmh < 10)
      throw Error('Invalid pull');
    const samples = await ctx.startRendering();
    const raw = new Float32Array(samples.length * 2);
    for (let ch = 0; ch < 2; ch++)
      samples.getChannelData(ch).forEach((x, i) => {
        raw[i * 2 + ch] = x;
      });
    const bytes = new Uint8Array(raw.buffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 16384)
      binary += String.fromCharCode(...bytes.subarray(i, i + 16384));
    return { pcm: btoa(binary), trace };
  } finally {
    sim.dispose();
  }
}

export async function booth() {
  const renderer = new THREE.WebGPURenderer({ antialias: true, alpha: true });
  renderer.setSize(1200, 600);
  renderer.setClearColor(0, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  await renderer.init();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const env = pmrem.fromScene(room, 0.035);
  const scene = new THREE.Scene();
  scene.environment = env.texture;
  scene.environmentIntensity = 0.7;
  const key = new THREE.DirectionalLight(0xffffff, 2.6);
  key.position.set(-4, 6, 2);
  const rim = new THREE.DirectionalLight(0xffffff, 3.5);
  rim.position.set(4, 3, -3);
  scene.add(key, rim, new THREE.HemisphereLight(0xffffff, 0x808080, 1.05));
  const camera = new THREE.OrthographicCamera(-3, 3, 1.5, -1.5, 0.1, 30);
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 600;
  const context = canvas.getContext('2d')!;
  return {
    async sample(id: CarId) {
      const preset = mountainPreset(id);
      const resources: Disposable[] = [];
      const car = buildVehicleMeshes(
        preset,
        resources,
        true,
        false,
        preset.track ? trackBody : undefined,
      );
      try {
        car.bodyMat.color.set(0x939393);
        car.bodyMat.vertexColors = false;
        let blocked = 0;
        car.root.traverse((node) => {
          if (node instanceof THREE.Mesh && node.material.map?.isCanvasTexture) {
            node.visible = false;
            blocked++;
          }
        });
        if (!blocked) throw Error('Missing inscription plane');
        const y = (car.wheelOffsets[0]!.y + car.wheelOffsets[2]!.y) / 2 + car.ghostCompression;
        car.wheelPivots.forEach((wheel, i) => {
          wheel.position.copy(car.wheelOffsets[i]!);
          wheel.position.y = y;
        });
        updateSignalLights(car, {
          brakingLightsOn: false,
          reverseLightsOn: false,
          hazardLightsOn: false,
          simTimeSec: 0,
        });
        scene.add(car.root, ...car.wheelPivots);
        const aim = y - preset.wheelRadiusM + 0.74;
        const poses = {
          side: [-10, 0, 0],
          front: [-6.8, 1.7, -7.4],
          rear: [-6.8, 1.7, 7.4],
        } as const;
        const views: Record<string, string> = {};
        for (const [view, [x, h, z]] of Object.entries(poses)) {
          camera.position.set(x, aim + h, z);
          camera.lookAt(0, aim, 0);
          await renderer.compileAsync(scene, camera);
          renderer.render(scene, camera);
          context.clearRect(0, 0, 1200, 600);
          context.filter = 'grayscale(1)';
          context.drawImage(renderer.domElement, 0, 0);
          views[view] = canvas.toDataURL().split(',')[1]!;
        }
        return { id: carId(preset), views, blocked, ...(await sound(id)) };
      } finally {
        scene.remove(car.root, ...car.wheelPivots);
        for (const r of resources) r.dispose();
      }
    },
    dispose() {
      env.dispose();
      room.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}
