import * as THREE from 'three';
import type { VehiclePreset } from '../shared/presets';
import { SURFACES } from '../shared/surfaces';
import type { WorldLayout } from '../shared/world-layout';
import {
  createAsphaltTexture,
  createBlobShadowTexture,
  createCobblestoneTexture,
  createSurfaceLabelTexture,
  createTrolleyRailTexture,
} from './textures';

export interface BuiltVehicleMeshes {
  readonly root: THREE.Group;
  applyDimensions(next: Readonly<VehiclePreset>): void;
  readonly wheelOffsets: readonly THREE.Vector3[];
  readonly bodyTiltGroup: THREE.Group;
  readonly bodyMesh: THREE.Mesh;
  readonly bodyMat: THREE.MeshStandardMaterial;
  readonly headMat: THREE.MeshStandardMaterial;
  readonly brakeMat: THREE.MeshStandardMaterial;
  readonly reverseMat: THREE.MeshStandardMaterial;
  readonly hazardMat: THREE.MeshStandardMaterial;
  readonly blobShadow: THREE.Mesh;
  readonly wheelPivots: [THREE.Group, THREE.Group, THREE.Group, THREE.Group];
  readonly wheelSpinners: [THREE.Group, THREE.Group, THREE.Group, THREE.Group];
}

export interface BuiltWhiteboxScene {
  readonly scene: THREE.Scene;
  readonly hemiLight: THREE.HemisphereLight;
  readonly sunLight: THREE.DirectionalLight;
  readonly fog: THREE.Fog;
  readonly vehicle: BuiltVehicleMeshes;
  readonly testBoxMesh: THREE.Mesh;
  readonly coneInstances: THREE.InstancedMesh;
  readonly dispose: () => void;
}

/** Builds the Phase 0/1 whitebox test track with instanced markers, curbs, cones, and car rig. */
export function buildWhiteboxScene(
  layout: WorldLayout,
  initialPreset: VehiclePreset,
): BuiltWhiteboxScene {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xdbeafe);
  const fog = new THREE.Fog(0xdbeafe, 150, 600);
  scene.fog = fog;

  const disposables: Array<{ dispose: () => void }> = [];

  // Hemisphere sky/ground bounce + single shadow-casting sun tracking player vehicle
  const hemiLight = new THREE.HemisphereLight(0xf8fafc, 0x64748b, 1.55);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfffbeb, 2.1);
  sunLight.position.set(45, 75, 40);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 1024;
  sunLight.shadow.mapSize.height = 1024;
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 200;
  const d = 48;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Base ground texture scaled to world extent so 2x2km maps stay crisp
  const asphaltTex = createAsphaltTexture();
  const rep = Math.max(20, Math.round(layout.halfExtentM / 8));
  asphaltTex.repeat.set(rep, rep);
  disposables.push(asphaltTex);
  const floorGeom = new THREE.PlaneGeometry(layout.halfExtentM * 2, layout.halfExtentM * 2);
  floorGeom.rotateX(-Math.PI * 0.5);
  const floorMat = new THREE.MeshStandardMaterial({
    map: asphaltTex,
    color: layout.landmarks && layout.landmarks.length > 0 ? 0x94a3b8 : 0xffffff,
    roughness: 0.9,
    metalness: 0.04,
  });
  const floorMesh = new THREE.Mesh(floorGeom, floorMat);
  floorMesh.receiveShadow = true;
  scene.add(floorMesh);
  disposables.push(floorGeom, floorMat);

  // Surface test pads (cobblestone / trolley rail)
  const cobbleTex = createCobblestoneTexture();
  const railTex = createTrolleyRailTexture();
  const cobbleMat = new THREE.MeshStandardMaterial({
    map: cobbleTex,
    roughness: 0.92,
    metalness: 0.05,
  });
  const railMat = new THREE.MeshStandardMaterial({
    map: railTex,
    roughness: 0.38,
    metalness: 0.42,
  });
  disposables.push(cobbleTex, railTex, cobbleMat, railMat);

  const dummy = new THREE.Object3D();
  // City pads share the same UVs. Scale a unit plane per segment and issue
  // one draw for each material, preserving the per-pad visual yaw.
  const padGeom = new THREE.PlaneGeometry(1, 1);
  padGeom.rotateX(-Math.PI * 0.5);
  disposables.push(padGeom);
  for (const surface of ['cobblestone', 'trolley_rail'] as const) {
    const pads = layout.surfacePads.filter((pad) => pad.surface === surface);
    if (!pads.length) continue;
    const mesh = new THREE.InstancedMesh(
      padGeom,
      surface === 'cobblestone' ? cobbleMat : railMat,
      pads.length,
    );
    for (const [i, pad] of pads.entries()) {
      dummy.position.set(pad.centerX, 0.012, pad.centerZ);
      dummy.rotation.set(0, pad.yawRad ?? 0, 0);
      dummy.scale.set(pad.halfWidthX * 2, 1, pad.halfLengthZ * 2);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.receiveShadow = true;
    scene.add(mesh);
    disposables.push(mesh);
  }

  // Painted entry signs only on whitebox track pads (keep city roads clean)
  if (!layout.landmarks?.length) {
    for (const pad of layout.surfacePads) {
      const surfDef = SURFACES[pad.surface];
      const labelTex = createSurfaceLabelTexture(pad.label, surfDef.badgeColorCss);
      const signGeom = new THREE.PlaneGeometry(Math.min(pad.halfWidthX * 1.4, 16), 3.6);
      signGeom.rotateX(-Math.PI * 0.5);
      const signMat = new THREE.MeshBasicMaterial({ map: labelTex, transparent: true });
      const signMesh = new THREE.Mesh(signGeom, signMat);
      signMesh.position.set(pad.centerX, 0.02, pad.centerZ + pad.halfLengthZ - 4);
      scene.add(signMesh);
      disposables.push(labelTex, signGeom, signMat);
    }
  }

  // Instanced lane markers (1 draw call for all road stripes & skidpad ring!)
  const markerGeom = new THREE.PlaneGeometry(1, 1);
  markerGeom.rotateX(-Math.PI * 0.5);
  const markerMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const markerMesh = new THREE.InstancedMesh(markerGeom, markerMat, layout.laneMarkers.length);
  const color = new THREE.Color();
  for (let i = 0; i < layout.laneMarkers.length; i += 1) {
    const m = layout.laneMarkers[i];
    if (!m) continue;
    dummy.position.set(m.x, 0.016, m.z);
    dummy.rotation.set(0, m.yawRad, 0);
    dummy.scale.set(m.halfWidthX * 2, 1, m.halfLengthZ * 2);
    dummy.updateMatrix();
    markerMesh.setMatrixAt(i, dummy.matrix);
    color.setHex(m.colorHex);
    markerMesh.setColorAt(i, color);
  }
  markerMesh.instanceMatrix.needsUpdate = true;
  if (markerMesh.instanceColor) markerMesh.instanceColor.needsUpdate = true;
  scene.add(markerMesh);
  disposables.push(markerMesh, markerGeom, markerMat);

  // Physics still streams individual wall segments. Their static visual
  // transforms can share a mesh even when many chunks fit in an ultrawide view.
  const barrierGeom = new THREE.BoxGeometry(1, 1, 1);
  disposables.push(barrierGeom);
  for (const [segments, color, roughness, castShadow] of [
    [layout.curbs, 0xf97316, 0.72, true],
    [layout.walls, 0x64748b, 0.85, false],
  ] as const) {
    if (!segments.length) continue;
    const material = new THREE.MeshStandardMaterial({ color, roughness });
    const mesh = new THREE.InstancedMesh(barrierGeom, material, segments.length);
    for (const [i, segment] of segments.entries()) {
      dummy.position.set(segment.centerX, segment.heightM * 0.5, segment.centerZ);
      dummy.rotation.set(0, segment.yawRad, 0);
      dummy.scale.set(segment.halfWidthX * 2, segment.heightM, segment.halfLengthZ * 2);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.receiveShadow = true;
    mesh.castShadow = castShadow;
    scene.add(mesh);
    disposables.push(mesh, material);
  }

  // Instanced destructible cones (1 draw call!)
  const coneGeom = new THREE.ConeGeometry(0.22, 0.72, 10);
  const coneMat = new THREE.MeshStandardMaterial({ color: 0xff5a1f, roughness: 0.55 });
  const coneInstances = new THREE.InstancedMesh(coneGeom, coneMat, layout.cones.length);
  coneInstances.castShadow = true;
  coneInstances.receiveShadow = true;
  coneInstances.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  coneInstances.frustumCulled = false;
  scene.add(coneInstances);
  disposables.push(coneInstances, coneGeom, coneMat);

  // Phase 0 physics verification box (falls at 120Hz right near spawn)
  const boxGeom = new THREE.BoxGeometry(1, 1, 1);
  const boxMat = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    roughness: 0.45,
    metalness: 0.1,
  });
  const testBoxMesh = new THREE.Mesh(boxGeom, boxMat);
  testBoxMesh.castShadow = true;
  testBoxMesh.receiveShadow = true;
  testBoxMesh.position.set(
    layout.testBoxSpawnPos.x,
    layout.testBoxSpawnPos.y,
    layout.testBoxSpawnPos.z,
  );
  scene.add(testBoxMesh);
  disposables.push(boxGeom, boxMat);

  // Player vehicle rig
  const vehicle = buildVehicleMeshes(initialPreset, disposables);
  scene.add(vehicle.root);

  return {
    scene,
    hemiLight,
    sunLight,
    fog,
    vehicle,
    testBoxMesh,
    coneInstances,
    dispose() {
      for (const item of disposables) {
        item.dispose();
      }
    },
  };
}

function buildVehicleMeshes(
  preset: VehiclePreset,
  disposables: Array<{ dispose: () => void }>,
): BuiltVehicleMeshes {
  const root = new THREE.Group();
  const bodyTiltGroup = new THREE.Group();
  root.add(bodyTiltGroup);

  const w = preset.halfWidthM * 2;
  const h = preset.halfHeightM * 2;
  const l = preset.halfLengthM * 2;

  const bodyMat = new THREE.MeshStandardMaterial({
    color: preset.bodyColorHex,
    roughness: 0.34,
    metalness: 0.42,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.18,
    metalness: 0.65,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.65,
    metalness: 0.25,
  });
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: 0xfef08a,
    emissiveIntensity: 1.5,
  });
  const brakeMat = new THREE.MeshStandardMaterial({
    color: 0x7f1d1d,
    emissive: 0xef4444,
    emissiveIntensity: 0.15,
  });
  const reverseMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    emissive: 0xffffff,
    emissiveIntensity: 0,
  });
  const hazardMat = new THREE.MeshStandardMaterial({
    color: 0x78350f,
    emissive: 0xf59e0b,
    emissiveIntensity: 0,
  });
  disposables.push(bodyMat, glassMat, trimMat, headMat, brakeMat, reverseMat, hazardMat);

  // Main chassis shell
  const bodyGeom = new THREE.BoxGeometry(w, h * 0.68, l);
  const bodyMesh = new THREE.Mesh(bodyGeom, bodyMat);
  bodyMesh.position.set(0, -0.05, 0);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyTiltGroup.add(bodyMesh);
  disposables.push(bodyGeom);

  // Cabin greenhouse
  const cabinGeom = new THREE.BoxGeometry(w * 0.84, h * 0.62, l * 0.52);
  const cabinMesh = new THREE.Mesh(cabinGeom, glassMat);
  cabinMesh.position.set(0, h * 0.45, 0.22);
  cabinMesh.castShadow = true;
  bodyTiltGroup.add(cabinMesh);
  disposables.push(cabinGeom);

  // Roof cap
  const roofGeom = new THREE.BoxGeometry(w * 0.78, 0.08, l * 0.36);
  const roofMesh = new THREE.Mesh(roofGeom, bodyMat);
  roofMesh.position.set(0, h * 0.77, 0.26);
  bodyTiltGroup.add(roofMesh);
  disposables.push(roofGeom);

  // Lights move with the body. One fixed instance buffer per circuit keeps
  // the brake, hazard and headlight intensities independently controllable.
  const lampGeom = new THREE.BoxGeometry(0.32, 0.12, 0.08);
  const hazGeom = new THREE.BoxGeometry(0.18, 0.11, 0.12);
  const heads = new THREE.InstancedMesh(lampGeom, headMat, 2);
  const brakes = new THREE.InstancedMesh(lampGeom, brakeMat, 2);
  const hazards = new THREE.InstancedMesh(hazGeom, hazardMat, 4);
  const transform = new THREE.Matrix4();
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? -w : w;
    heads.setMatrixAt(i, transform.makeTranslation(side * 0.34, 0, -l * 0.5));
    brakes.setMatrixAt(i, transform.makeTranslation(side * 0.34, 0.04, l * 0.5));
    hazards.setMatrixAt(i, transform.makeTranslation(side * 0.44, 0.02, -l * 0.48));
    hazards.setMatrixAt(i + 2, transform.makeTranslation(side * 0.44, 0.04, l * 0.49));
  }
  bodyTiltGroup.add(heads, brakes, hazards);
  disposables.push(heads, brakes, hazards);

  // Small center reverse bar
  const revGeom = new THREE.BoxGeometry(0.46, 0.07, 0.06);
  const revMesh = new THREE.Mesh(revGeom, reverseMat);
  revMesh.position.set(0, -0.02, l * 0.5);
  bodyTiltGroup.add(revMesh);

  disposables.push(lampGeom, revGeom, hazGeom);

  // Soft grounding blob shadow directly beneath car
  const blobTex = createBlobShadowTexture();
  const blobGeom = new THREE.PlaneGeometry(w * 1.42, l * 1.24);
  blobGeom.rotateX(-Math.PI * 0.5);
  const blobMat = new THREE.MeshBasicMaterial({
    map: blobTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.9,
  });
  const blobShadow = new THREE.Mesh(blobGeom, blobMat);
  blobShadow.position.set(0, 0.028, 0);
  disposables.push(blobTex, blobGeom, blobMat);

  // 4 articulated wheels (separate steer pivot + spin group)
  const tireGeom = new THREE.CylinderGeometry(preset.wheelRadiusM, preset.wheelRadiusM, 0.26, 18);
  tireGeom.rotateZ(Math.PI * 0.5);
  const hubGeom = new THREE.BoxGeometry(0.28, 0.14, 0.42);
  const hubMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.7,
    roughness: 0.3,
  });
  disposables.push(tireGeom, hubGeom, hubMat);

  const pivots: THREE.Group[] = [];
  const spinners: THREE.Group[] = [];
  for (let i = 0; i < 4; i += 1) {
    const pivot = new THREE.Group();
    const spinner = new THREE.Group();
    const tireMesh = new THREE.Mesh(tireGeom, trimMat);
    tireMesh.castShadow = true;
    const hubBar = new THREE.Mesh(hubGeom, hubMat);
    spinner.add(tireMesh, hubBar);
    pivot.add(spinner);
    pivots.push(pivot);
    spinners.push(spinner);
  }

  const wheelOffsets = pivots.map(() => new THREE.Vector3());
  const initialRadius = preset.wheelRadiusM;
  // Always scale from the geometry's original dimensions. Garage swaps must not compound.
  function applyDimensions(next: Readonly<VehiclePreset>) {
    const widthScale = (next.halfWidthM * 2) / w;
    const lengthScale = (next.halfLengthM * 2) / l;
    bodyTiltGroup.scale.set(widthScale, (next.halfHeightM * 2) / h, lengthScale);
    blobShadow.scale.set(widthScale, 1, lengthScale);
    for (const [i, pivot] of pivots.entries()) {
      pivot.scale.set(1, next.wheelRadiusM / initialRadius, next.wheelRadiusM / initialRadius);
      wheelOffsets[i]!.set(
        i % 2 === 0 ? -next.halfTrackM : next.halfTrackM,
        -next.halfHeightM + 0.08 - next.suspension.restLengthM,
        i < 2 ? -next.frontAxleZM : next.rearAxleZM,
      );
    }
  }
  applyDimensions(preset);
  // Wheels and blob shadow are added to scene via root's parent when attached;
  // keep them as direct children on a detached world space holder via scene.add in controller.
  return {
    root,
    applyDimensions,
    wheelOffsets,
    bodyTiltGroup,
    bodyMesh,
    bodyMat,
    headMat,
    brakeMat,
    reverseMat,
    hazardMat,
    blobShadow,
    wheelPivots: [pivots[0]!, pivots[1]!, pivots[2]!, pivots[3]!],
    wheelSpinners: [spinners[0]!, spinners[1]!, spinners[2]!, spinners[3]!],
  };
}
