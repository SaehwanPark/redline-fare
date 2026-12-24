import { MeshPhysicalNodeMaterial, type Node } from 'three/webgpu';
import { CircuitShadow } from './circuit-shadow';
import { wheelContacts, type WheelContact } from './wheel-contact';
import * as THREE from 'three';
import type { VehicleSnapshot } from '../shared/types';
import type { VehiclePreset } from '../shared/presets';
import { buildWheel, tyreRadius } from './alloy-wheel';
import { buildCoachwork } from './vehicle-coachwork';
import type { MeshBatch, Point, Disposable } from './mesh-batch';
import { createBlobShadowTexture } from './textures';

function plate(label: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 88;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw Error('Missing canvas for plate');
  ctx.fillStyle = '#eff2f3';
  ctx.fillRect(0, 0, 256, 88);
  ctx.fillStyle = '#264b90';
  ctx.fillRect(0, 0, 256, 14);
  ctx.fillStyle = '#edbd34';
  ctx.fillRect(0, 77, 256, 11);
  ctx.fillStyle = '#102246';
  ctx.font = '900 65px system-ui';
  ctx.textAlign = 'center';
  ctx.fillText(label, 128, 69, 225);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

export function buildVehicleMeshes(
  preset: VehiclePreset,
  disposables: Disposable[],
  circuit = false,
  reflective = false,
  coachwork: typeof buildCoachwork = buildCoachwork,
) {
  const root = new THREE.Group();
  const footprint = new THREE.Vector2();
  const bodyTiltGroup = new THREE.Group();
  root.add(bodyTiltGroup);

  const Physical = reflective ? MeshPhysicalNodeMaterial : THREE.MeshPhysicalMaterial;
  const bodyMat = new Physical({
    color: preset.bodyColorHex,
    roughness: circuit ? 0.218 : 0.234,
    metalness: 0.52,
    clearcoat: 0.91,
    clearcoatRoughness: 0.082,
    vertexColors: true,
  });
  const glassMat = new Physical({
    color: 0x122433,
    roughness: 0.052,
    metalness: 0.1,
    ior: 1.76,
    clearcoat: 0.52,
    clearcoatRoughness: 0.07,
  });
  function coat(finish: (glass: boolean) => Node<'vec4'>, ambient?: Node) {
    if (
      bodyMat instanceof MeshPhysicalNodeMaterial &&
      glassMat instanceof MeshPhysicalNodeMaterial
    ) {
      if (ambient) bodyMat.envNode = glassMat.envNode = ambient;
      bodyMat.outputNode = finish(false);
      glassMat.outputNode = finish(true);
    }
  }
  const trimMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.45,
    metalness: 0.21,
  });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfff8de, emissive: 0xfff2cc });
  const brakeMat = new THREE.MeshStandardMaterial({
    color: 0xc60e1a,
    emissive: 0xff1823,
    roughness: 0.19,
  });
  const reverseMat = new THREE.MeshStandardMaterial({ color: 0xaabccc, emissive: 0xffffff });
  const hazardMat = new THREE.MeshStandardMaterial({ color: 0x78350f, emissive: 0xff9f11 });
  type Part = keyof ReturnType<typeof buildCoachwork>;
  const components = new Map<Part, THREE.Mesh>();
  function addPart(key: Part, material: THREE.Material, shadow = false) {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
    mesh.castShadow = shadow;
    mesh.receiveShadow = shadow;
    bodyTiltGroup.add(mesh);
    components.set(key, mesh);
    disposables.push(material, { dispose: () => mesh.geometry.dispose() });
  }
  addPart('paint', bodyMat, true);
  addPart('glass', glassMat);
  addPart('trim', trimMat, true);
  addPart('heads', headMat);
  addPart('brakes', brakeMat);
  addPart('reverse', reverseMat);
  addPart('hazards', hazardMat);
  const map = plate(preset.mountain?.id.toUpperCase() ?? 'PHL  215');
  const plateMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.474, 0.165),
    new THREE.MeshBasicMaterial({ map }),
  );
  bodyTiltGroup.add(plateMesh);
  disposables.push(map, plateMesh.geometry, plateMesh.material);

  const blobTex = createBlobShadowTexture();
  const circuitShadow = circuit ? new CircuitShadow() : undefined;
  const blobGeom = circuitShadow?.geometry ?? new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const blobMat = new THREE.MeshBasicMaterial({
    map: blobTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.95,
  });
  const blobShadow = new THREE.Mesh(blobGeom, blobMat);
  disposables.push(blobTex, blobGeom, blobMat);

  let wheelId = preset.id;
  let wheelGeometry = buildWheel(wheelId);
  disposables.push({ dispose: () => wheelGeometry.dispose() });
  const wheels: THREE.Mesh[] = [];
  const wheelPivots: THREE.Group[] = [];
  const wheelSpinners: THREE.Group[] = [];
  const wheelOffsets: THREE.Vector3[] = [];
  const contact = wheelContacts(root, disposables);
  let radius = preset.wheelRadiusM;
  let restLength = preset.suspension.restLengthM;
  for (let i = 0; i < 4; i++) {
    const pivot = new THREE.Group();
    const spinner = new THREE.Group();
    const wheel = new THREE.Mesh(wheelGeometry, trimMat);
    // Turn only the mesh on the left. The pivot steers and the spinner
    // rotates about the same local X axis on both sides of each axle.
    if (i % 2 === 0) wheel.rotation.y = Math.PI;
    spinner.add(wheel);
    wheels.push(wheel);
    pivot.add(spinner);
    wheelPivots.push(pivot);
    wheelSpinners.push(spinner);
    wheelOffsets.push(new THREE.Vector3());
  }

  const vents: THREE.Mesh[] = [];
  const wing = preset.track?.electric
    ? new THREE.Mesh(new THREE.BufferGeometry(), trimMat)
    : undefined;
  if (wing) {
    wing.castShadow = true;
    bodyTiltGroup.add(wing);
    disposables.push({ dispose: () => wing.geometry.dispose() });
  }
  if (preset.track?.model === 'gt2' || preset.track?.model === 'gt3') {
    const cap = new THREE.CylinderGeometry(0.227, 0.227, 0.012, 36).rotateZ(Math.PI / 2);
    const cover = new THREE.MeshStandardMaterial({
      color: 0x293441,
      metalness: 0.6,
      roughness: 0.29,
    });
    for (let i = 2; i < 4; i++) {
      const disk = new THREE.Mesh(cap, cover);
      disk.position.x = i === 2 ? -0.122 : 0.122;
      wheelSpinners[i]!.add(disk);
    }
    disposables.push(cap, cover);
  }

  // Only rebuild on a garage change. The simulation keeps the same original
  // dimensions, axle centres and steer/spin transforms for every wheel.
  function applyDimensions(next: Readonly<VehiclePreset>) {
    if (next.id !== wheelId) {
      wheelId = next.id;
      wheelGeometry.dispose();
      wheelGeometry = buildWheel(wheelId);
      for (const wheel of wheels) wheel.geometry = wheelGeometry;
    }
    radius = next.wheelRadiusM;
    restLength = next.suspension.restLengthM;
    footprint.set(next.halfWidthM * 2, next.halfLengthM * 2);
    type Panel = { panel: MeshBatch; pivot: Point };
    const parts: ReturnType<typeof buildCoachwork> & { wing?: Panel; vents?: Panel[] } =
      coachwork(next);
    if (parts.vents) {
      for (let i = 0; i < parts.vents.length; i++) {
        const { panel, pivot } = parts.vents[i]!;
        let mesh = vents[i];
        if (!mesh) {
          mesh = new THREE.Mesh(new THREE.BufferGeometry(), trimMat);
          vents.push(mesh);
          bodyTiltGroup.add(mesh);
          const blade = mesh;
          disposables.push({ dispose: () => blade.geometry.dispose() });
        }
        mesh.geometry.dispose();
        mesh.geometry = panel.build();
        mesh.position.set(...pivot);
        mesh.rotation.x = -(next.track?.hybrid?.frontFlapRad ?? 0);
      }
    }
    if (wing && parts.wing) {
      wing.geometry.dispose();
      wing.geometry = parts.wing.panel.build();
      wing.position.set(...parts.wing.pivot);
      wing.rotation.x = -0.37;
    }
    for (const [key, mesh] of components) {
      mesh.geometry.dispose();
      mesh.geometry = parts[key].build();
    }
    plateMesh.visible = !next.track;
    plateMesh.position.set(0, -0.477, next.halfLengthM + 0.042);
    blobShadow.scale.set(next.halfWidthM * 2.8, 1, next.halfLengthM * 2.48);
    for (let i = 0; i < 4; i++) {
      wheelPivots[i]!.scale.set(
        next.mountain ? next.mountain.tyreWidthM / 0.21 : 1,
        next.wheelRadiusM / tyreRadius,
        next.wheelRadiusM / tyreRadius,
      );
      wheelOffsets[i]!.set(
        i % 2 === 0 ? -next.halfTrackM : next.halfTrackM,
        -next.halfHeightM +
          (next.track ? 0.28 + (i < 2 ? next.track.frontDropM : next.track.rearDropM) : 0.08) -
          next.suspension.restLengthM,
        i < 2 ? -next.frontAxleZM : next.rearAxleZM,
      );
    }
  }
  function positionWheels(wheels: readonly Readonly<WheelContact>[], parked = false) {
    for (let i = 0; i < 4; i++) {
      contact.place(
        wheelPivots[i]!,
        wheelSpinners[i]!,
        wheelOffsets[i]!,
        restLength,
        radius,
        wheels[i]!,
        parked,
      );
    }
    blobMat.opacity = 0.39 + 0.132 * contact.finish();
  }
  applyDimensions(preset);
  return {
    root,
    coat,
    applyDimensions,
    positionWheels,
    tyreShadows: contact.mesh,
    footprint,
    ghostCompression: preset.track
      ? (preset.massKg * 9.81 * 0.25) / preset.suspension.springRateNm
      : 0.075,
    wheelOffsets,
    bodyTiltGroup,
    wing,
    vents,
    bodyMat,
    headMat,
    brakeMat,
    reverseMat,
    hazardMat,
    blobShadow,
    circuitShadow,
    wheelPivots,
    wheelSpinners,
  };
}

export type BuiltVehicleMeshes = ReturnType<typeof buildVehicleMeshes>;

export function rearIntensity(braking: boolean, glow: number) {
  return braking ? 2.6 : 0.15 + 0.237 * glow * glow;
}

export function updateSignalLights(
  veh: BuiltVehicleMeshes,
  snapshot: Pick<
    VehicleSnapshot,
    'brakingLightsOn' | 'reverseLightsOn' | 'hazardLightsOn' | 'simTimeSec'
  >,
  glow = 0,
) {
  // Brake, reverse, & blinking hazard lights
  veh.brakeMat.emissiveIntensity = rearIntensity(snapshot.brakingLightsOn, glow);
  veh.reverseMat.emissiveIntensity = snapshot.reverseLightsOn ? 2.2 : 0.0;
  const hazardBlink = snapshot.hazardLightsOn && Math.floor(snapshot.simTimeSec * 4.8) % 2 === 0;
  veh.hazardMat.emissiveIntensity = hazardBlink ? 2.8 : 0.0;
}
