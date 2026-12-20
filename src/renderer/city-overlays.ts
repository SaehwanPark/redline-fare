import * as THREE from 'three';
import type {
  ActiveTrouble,
  CurbZoneVisual,
  NavGuideWaypoint,
  NpcRenderBuffer,
} from '../shared/phase2-types';
import { evaluateSignalAspect, type RoadGraph } from '../shared/road-graph';
import type { WorldLayout } from '../shared/world-layout';
import { buildLandmarks, type BuiltLandmarks } from './landmarks';
import { createBlobShadowTexture } from './textures';

const MAX_CHEVRONS = 64;
const MAX_TROUBLE_PROPS = 8;
const MAX_NPC_SLOTS = 48;

interface SignalLensEntry {
  nodeIndex: number;
  edgeIndex: number;
  meshIndex: number;
}

/**
 * Low-draw-call instanced overlays for the 4x4 Mini City:
 * - City buildings & raised sidewalks
 * - Traffic signals driven by deterministic signal phases
 * - 5 NPC vehicle archetypes (sedan/heavy instanced meshes + blob shadows + turn/brake/hazard indicators)
 * - 3D translucent floor guide chevrons (with braking-hint tinting)
 * - Active pickup/dropoff curb zone highlight & corner beacons
 * - Active trouble barricades / warning lights
 * Zero allocations inside update().
 */
export class CityOverlays {
  readonly group = new THREE.Group();
  private readonly disposables: Array<{ dispose: () => void }> = [];
  private readonly graph: RoadGraph;

  private readonly npcCarMesh: THREE.InstancedMesh;
  private readonly npcCarCabinMesh: THREE.InstancedMesh;
  private readonly npcHeavyMesh: THREE.InstancedMesh;
  private readonly npcShadowMesh: THREE.InstancedMesh;
  private readonly npcBlinkLeftMesh: THREE.InstancedMesh;
  private readonly npcBlinkRightMesh: THREE.InstancedMesh;
  private readonly npcBrakeMesh: THREE.InstancedMesh;

  private readonly chevronMesh: THREE.InstancedMesh;
  private readonly troubleBarricadeMesh: THREE.InstancedMesh;
  private readonly troubleBeaconMesh: THREE.InstancedMesh;

  private readonly curbGroup = new THREE.Group();
  private readonly curbMat: THREE.MeshBasicMaterial;
  private readonly curbRingMat: THREE.MeshBasicMaterial;

  private readonly signalLensMesh: THREE.InstancedMesh;
  private readonly signalEntries: SignalLensEntry[] = [];
  private readonly builtLandmarks: BuiltLandmarks | null;

  private readonly dummyPos = new THREE.Vector3();
  private readonly dummyScale = new THREE.Vector3(1, 1, 1);
  private readonly dummyQuat = new THREE.Quaternion();
  private readonly dummyEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly dummyMat = new THREE.Matrix4();
  private readonly dummyColor = new THREE.Color();
  private readonly colorRed = new THREE.Color(0xef4444);
  private readonly colorYellow = new THREE.Color(0xfacc15);
  private readonly colorGreen = new THREE.Color(0x22c55e);
  private readonly colorNavNormal = new THREE.Color(0x38bdf8);
  private readonly colorNavBrake = new THREE.Color(0xf97316);
  private readonly colorAmber = new THREE.Color(0xf59e0b);
  private readonly colorOff = new THREE.Color(0x334155);
  private lastSignalUpdateSec = -10;

  constructor(graph: RoadGraph, layout?: WorldLayout) {
    this.graph = graph;

    // 0. World Water (Schuylkill River), Parks, Road Deck (clean bridges & curves), & Potholes
    if (layout?.waterZones && layout.waterZones.length > 0) {
      const wGeom = new THREE.PlaneGeometry(1, 1);
      wGeom.rotateX(-Math.PI * 0.5);
      const wMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.22,
        metalness: 0.35,
      });
      const wMesh = new THREE.InstancedMesh(wGeom, wMat, layout.waterZones.length);
      for (let i = 0; i < layout.waterZones.length; i += 1) {
        const wz = layout.waterZones[i]!;
        this.dummyEuler.set(0, wz.yawRad, 0);
        this.dummyQuat.setFromEuler(this.dummyEuler);
        this.dummyPos.set(wz.x, 0.005, wz.z);
        this.dummyScale.set(wz.halfWidthX * 2, 1, wz.halfLengthZ * 2);
        this.dummyMat.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
        wMesh.setMatrixAt(i, this.dummyMat);
        this.dummyColor.setHex(wz.colorHex);
        wMesh.setColorAt(i, this.dummyColor);
      }
      wMesh.instanceMatrix.needsUpdate = true;
      if (wMesh.instanceColor) wMesh.instanceColor.needsUpdate = true;
      this.group.add(wMesh);
      this.disposables.push(wGeom, wMat);
    }

    if (layout?.parkZones && layout.parkZones.length > 0) {
      const pGeom = new THREE.PlaneGeometry(1, 1);
      pGeom.rotateX(-Math.PI * 0.5);
      const pMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94 });
      const pMesh = new THREE.InstancedMesh(pGeom, pMat, layout.parkZones.length);
      for (let i = 0; i < layout.parkZones.length; i += 1) {
        const pk = layout.parkZones[i]!;
        this.dummyEuler.set(0, pk.yawRad, 0);
        this.dummyQuat.setFromEuler(this.dummyEuler);
        this.dummyPos.set(pk.x, 0.008, pk.z);
        this.dummyScale.set(pk.halfWidthX * 2, 1, pk.halfLengthZ * 2);
        this.dummyMat.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
        pMesh.setMatrixAt(i, this.dummyMat);
        this.dummyColor.setHex(pk.colorHex);
        pMesh.setColorAt(i, this.dummyColor);
      }
      pMesh.instanceMatrix.needsUpdate = true;
      if (pMesh.instanceColor) pMesh.instanceColor.needsUpdate = true;
      this.group.add(pMesh);
      this.disposables.push(pGeom, pMat);
    }

    // Instanced road decks for crisp bridges over rivers, angled Parkway, and curved Kelly Drive
    if (graph.edges.length > 0) {
      const deckEntries: Array<{
        x: number;
        z: number;
        w: number;
        len: number;
        yaw: number;
        color: number;
      }> = [];
      const seenPairs = new Set<string>();
      for (const edge of graph.edges) {
        const a = edge.fromNodeIndex;
        const b = edge.toNodeIndex;
        const key = a < b ? `${a}_${b}` : `${b}_${a}`;
        if (seenPairs.has(key)) continue;
        seenPairs.add(key);
        const nA = graph.nodes[a]!;
        const nB = graph.nodes[b]!;
        const fullLen = Math.hypot(nB.x - nA.x, nB.z - nA.z);
        deckEntries.push({
          x: (nA.x + nB.x) * 0.5,
          z: (nA.z + nB.z) * 0.5,
          w: edge.roadHalfWidthM * 2,
          len: fullLen + edge.roadHalfWidthM * 1.4,
          yaw: edge.yawRad,
          color:
            edge.surface === 'cobblestone'
              ? 0x6f6258
              : edge.surface === 'trolley_rail'
                ? 0x3b4858
                : edge.district === 'highway'
                  ? 0x2c3440
                  : 0x3f4754,
        });
      }
      const dGeom = new THREE.PlaneGeometry(1, 1);
      dGeom.rotateX(-Math.PI * 0.5);
      const dMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 });
      const dMesh = new THREE.InstancedMesh(dGeom, dMat, deckEntries.length);
      dMesh.receiveShadow = true;
      for (let i = 0; i < deckEntries.length; i += 1) {
        const de = deckEntries[i]!;
        this.dummyEuler.set(0, de.yaw, 0);
        this.dummyQuat.setFromEuler(this.dummyEuler);
        this.dummyPos.set(de.x, 0.01, de.z);
        this.dummyScale.set(de.w, 1, de.len);
        this.dummyMat.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
        dMesh.setMatrixAt(i, this.dummyMat);
        this.dummyColor.setHex(de.color);
        dMesh.setColorAt(i, this.dummyColor);
      }
      dMesh.instanceMatrix.needsUpdate = true;
      if (dMesh.instanceColor) dMesh.instanceColor.needsUpdate = true;
      this.group.add(dMesh);
      this.disposables.push(dGeom, dMat);
    }

    if (layout?.potholes && layout.potholes.length > 0) {
      const phGeom = new THREE.CircleGeometry(1, 10);
      phGeom.rotateX(-Math.PI * 0.5);
      const phMat = new THREE.MeshBasicMaterial({ color: 0x111827 });
      const phMesh = new THREE.InstancedMesh(phGeom, phMat, layout.potholes.length);
      for (let i = 0; i < layout.potholes.length; i += 1) {
        const ph = layout.potholes[i]!;
        this.dummyQuat.identity();
        this.dummyPos.set(ph.x, 0.022, ph.z);
        this.dummyScale.set(ph.radiusM, 1, ph.radiusM);
        this.dummyMat.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
        phMesh.setMatrixAt(i, this.dummyMat);
      }
      phMesh.instanceMatrix.needsUpdate = true;
      this.group.add(phMesh);
      this.disposables.push(phGeom, phMat);
    }

    // 0b. Iconic Landmarks
    if (layout?.landmarks && layout.landmarks.length > 0) {
      this.builtLandmarks = buildLandmarks(layout.landmarks);
      this.group.add(this.builtLandmarks.group);
    } else {
      this.builtLandmarks = null;
    }

    // 1. Buildings + raised sidewalks (3 draw calls total!)
    const blockCount = graph.buildings.length;
    if (blockCount > 0) {
      const sidewalkGeom = new THREE.BoxGeometry(1, 0.24, 1);
      const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.92 });
      const sidewalkMesh = new THREE.InstancedMesh(sidewalkGeom, sidewalkMat, blockCount);
      sidewalkMesh.receiveShadow = true;

      const bldgGeom = new THREE.BoxGeometry(1, 1, 1);
      const bldgMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.72,
        metalness: 0.14,
      });
      const bldgMesh = new THREE.InstancedMesh(bldgGeom, bldgMat, blockCount);
      bldgMesh.castShadow = true;
      bldgMesh.receiveShadow = true;

      const trimGeom = new THREE.BoxGeometry(1, 0.55, 1);
      const trimMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
      const trimMesh = new THREE.InstancedMesh(trimGeom, trimMat, blockCount);

      for (let i = 0; i < blockCount; i += 1) {
        const b = graph.buildings[i]!;
        // Sidewalk plinth slightly wider than building footprint
        this.dummyPos.set(b.centerX, 0.12, b.centerZ);
        this.dummyEuler.set(0, b.yawRad ?? 0, 0);
        this.dummyQuat.setFromEuler(this.dummyEuler);
        this.dummyScale.set(b.halfWidthX * 2 + 5.6, 1, b.halfLengthZ * 2 + 5.6);
        this.dummyMat.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
        sidewalkMesh.setMatrixAt(i, this.dummyMat);

        this.dummyPos.set(b.centerX, b.heightM * 0.5, b.centerZ);
        this.dummyScale.set(b.halfWidthX * 2, b.heightM, b.halfLengthZ * 2);
        this.dummyMat.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
        bldgMesh.setMatrixAt(i, this.dummyMat);
        this.dummyColor.setHex(b.colorHex);
        bldgMesh.setColorAt(i, this.dummyColor);

        this.dummyPos.set(b.centerX, b.heightM + 0.25, b.centerZ);
        this.dummyScale.set(b.halfWidthX * 2 + 0.8, 1, b.halfLengthZ * 2 + 0.8);
        this.dummyMat.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
        trimMesh.setMatrixAt(i, this.dummyMat);
        this.dummyColor.setHex(b.trimColorHex);
        trimMesh.setColorAt(i, this.dummyColor);
      }
      sidewalkMesh.instanceMatrix.needsUpdate = true;
      bldgMesh.instanceMatrix.needsUpdate = true;
      if (bldgMesh.instanceColor) bldgMesh.instanceColor.needsUpdate = true;
      trimMesh.instanceMatrix.needsUpdate = true;
      if (trimMesh.instanceColor) trimMesh.instanceColor.needsUpdate = true;
      this.group.add(sidewalkMesh, bldgMesh, trimMesh);
      this.disposables.push(sidewalkGeom, sidewalkMat, bldgGeom, bldgMat, trimGeom, trimMat);
    }

    // 2. Traffic Signal Poles + Aspect Lenses (2 draw calls total!)
    for (const node of graph.nodes) {
      if (!node.hasSignal) continue;
      for (const inIdx of node.incomingEdgeIndices) {
        this.signalEntries.push({
          nodeIndex: node.index,
          edgeIndex: inIdx,
          meshIndex: this.signalEntries.length,
        });
      }
    }
    const sigCount = Math.max(1, this.signalEntries.length);
    const poleGeom = new THREE.BoxGeometry(0.24, 5.2, 0.24);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });
    const poleMesh = new THREE.InstancedMesh(poleGeom, poleMat, sigCount);

    const lensGeom = new THREE.BoxGeometry(1.1, 0.42, 0.34);
    const lensMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.signalLensMesh = new THREE.InstancedMesh(lensGeom, lensMat, sigCount);

    for (let i = 0; i < this.signalEntries.length; i += 1) {
      const entry = this.signalEntries[i]!;
      const edge = graph.edges[entry.edgeIndex]!;
      const px = edge.endX + edge.rightX * (edge.roadHalfWidthM + 1.2);
      const pz = edge.endZ + edge.rightZ * (edge.roadHalfWidthM + 1.2);
      this.dummyEuler.set(0, edge.yawRad, 0);
      this.dummyQuat.setFromEuler(this.dummyEuler);
      this.dummyPos.set(px, 2.6, pz);
      this.dummyScale.set(1, 1, 1);
      this.dummyMat.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
      poleMesh.setMatrixAt(i, this.dummyMat);

      this.dummyPos.set(px - edge.rightX * 1.0, 5.1, pz - edge.rightZ * 1.0);
      this.dummyMat.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
      this.signalLensMesh.setMatrixAt(i, this.dummyMat);
      this.signalLensMesh.setColorAt(i, this.colorGreen);
    }
    poleMesh.count = this.signalEntries.length;
    this.signalLensMesh.count = this.signalEntries.length;
    poleMesh.instanceMatrix.needsUpdate = true;
    this.signalLensMesh.instanceMatrix.needsUpdate = true;
    if (this.signalLensMesh.instanceColor) this.signalLensMesh.instanceColor.needsUpdate = true;
    this.group.add(poleMesh, this.signalLensMesh);
    this.disposables.push(poleGeom, poleMat, lensGeom, lensMat);

    // 3. NPC Vehicles (sedans + cabins + heavy SEPTA buses/trucks + blob shadows + blinkers/brakes)
    const carGeom = new THREE.BoxGeometry(1, 0.56, 1);
    const carMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.42,
      metalness: 0.35,
    });
    this.npcCarMesh = new THREE.InstancedMesh(carGeom, carMat, MAX_NPC_SLOTS);
    this.npcCarMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.npcCarMesh.frustumCulled = false;

    const cabinGeom = new THREE.BoxGeometry(0.84, 0.46, 0.52);
    const cabinMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.25,
      metalness: 0.6,
    });
    this.npcCarCabinMesh = new THREE.InstancedMesh(cabinGeom, cabinMat, MAX_NPC_SLOTS);
    this.npcCarCabinMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.npcCarCabinMesh.frustumCulled = false;

    const heavyGeom = new THREE.BoxGeometry(1, 1, 1);
    const heavyMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.5,
      metalness: 0.18,
    });
    this.npcHeavyMesh = new THREE.InstancedMesh(heavyGeom, heavyMat, MAX_NPC_SLOTS);
    this.npcHeavyMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.npcHeavyMesh.frustumCulled = false;

    const blobTex = createBlobShadowTexture();
    const blobGeom = new THREE.PlaneGeometry(1, 1);
    blobGeom.rotateX(-Math.PI * 0.5);
    const blobMat = new THREE.MeshBasicMaterial({
      map: blobTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.85,
    });
    this.npcShadowMesh = new THREE.InstancedMesh(blobGeom, blobMat, MAX_NPC_SLOTS);
    this.npcShadowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.npcShadowMesh.frustumCulled = false;

    const sigLightGeom = new THREE.BoxGeometry(0.32, 0.18, 0.18);
    const blinkMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
    const brakeMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    this.npcBlinkLeftMesh = new THREE.InstancedMesh(sigLightGeom, blinkMat, MAX_NPC_SLOTS);
    this.npcBlinkRightMesh = new THREE.InstancedMesh(sigLightGeom, blinkMat, MAX_NPC_SLOTS);
    this.npcBrakeMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1.1, 0.14, 0.12),
      brakeMat,
      MAX_NPC_SLOTS,
    );
    this.npcBlinkLeftMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.npcBlinkRightMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.npcBrakeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.npcBlinkLeftMesh.frustumCulled = false;
    this.npcBlinkRightMesh.frustumCulled = false;
    this.npcBrakeMesh.frustumCulled = false;

    this.npcCarMesh.count = 0;
    this.npcCarCabinMesh.count = 0;
    this.npcHeavyMesh.count = 0;
    this.npcShadowMesh.count = 0;
    this.npcBlinkLeftMesh.count = 0;
    this.npcBlinkRightMesh.count = 0;
    this.npcBrakeMesh.count = 0;

    this.group.add(
      this.npcShadowMesh,
      this.npcCarMesh,
      this.npcCarCabinMesh,
      this.npcHeavyMesh,
      this.npcBlinkLeftMesh,
      this.npcBlinkRightMesh,
      this.npcBrakeMesh,
    );
    this.disposables.push(
      carGeom,
      carMat,
      cabinGeom,
      cabinMat,
      heavyGeom,
      heavyMat,
      blobTex,
      blobGeom,
      blobMat,
      sigLightGeom,
      blinkMat,
      brakeMat,
      this.npcBrakeMesh.geometry,
    );

    // 4. 3D Floor Navigation Chevrons (1 draw call!)
    const chevShape = new THREE.Shape();
    chevShape.moveTo(0, 1.35);
    chevShape.lineTo(1.2, -0.55);
    chevShape.lineTo(0.65, -0.55);
    chevShape.lineTo(0, 0.45);
    chevShape.lineTo(-0.65, -0.55);
    chevShape.lineTo(-1.2, -0.55);
    chevShape.closePath();
    const chevGeom = new THREE.ShapeGeometry(chevShape);
    // Lay flat in XZ with tip pointing along -Z (vehicle forward)
    chevGeom.rotateX(-Math.PI * 0.5);
    const chevMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.chevronMesh = new THREE.InstancedMesh(chevGeom, chevMat, MAX_CHEVRONS);
    this.chevronMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.chevronMesh.frustumCulled = false;
    this.chevronMesh.count = 0;
    this.group.add(this.chevronMesh);
    this.disposables.push(chevGeom, chevMat);

    // 5. Active Pickup / Dropoff Curb Zone Highlight
    const padGeom = new THREE.PlaneGeometry(1, 1);
    padGeom.rotateX(-Math.PI * 0.5);
    this.curbMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    const padMesh = new THREE.Mesh(padGeom, this.curbMat);
    padMesh.position.y = 0.045;

    const beaconGeom = new THREE.CylinderGeometry(0.18, 0.18, 2.2, 8);
    this.curbRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.78,
    });
    const b1 = new THREE.Mesh(beaconGeom, this.curbRingMat);
    b1.position.set(0.48, 1.1, -0.48);
    const b2 = new THREE.Mesh(beaconGeom, this.curbRingMat);
    b2.position.set(0.48, 1.1, 0.48);
    this.curbGroup.add(padMesh, b1, b2);
    this.curbGroup.visible = false;
    this.group.add(this.curbGroup);
    this.disposables.push(padGeom, this.curbMat, beaconGeom, this.curbRingMat);

    // 6. Active Trouble Barricades + Flashing Warning Beacons
    const barGeom = new THREE.BoxGeometry(3.2, 0.95, 0.6);
    const barMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.6 });
    this.troubleBarricadeMesh = new THREE.InstancedMesh(barGeom, barMat, MAX_TROUBLE_PROPS);
    this.troubleBarricadeMesh.count = 0;

    const tBeaconGeom = new THREE.BoxGeometry(1.4, 0.35, 0.4);
    const tBeaconMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    this.troubleBeaconMesh = new THREE.InstancedMesh(tBeaconGeom, tBeaconMat, MAX_TROUBLE_PROPS);
    this.troubleBeaconMesh.count = 0;

    this.group.add(this.troubleBarricadeMesh, this.troubleBeaconMesh);
    this.disposables.push(barGeom, barMat, tBeaconGeom, tBeaconMat);
  }

  update(
    simTimeSec: number,
    npcs: Readonly<NpcRenderBuffer>,
    guidePoints: readonly NavGuideWaypoint[],
    nav3dEnabled: boolean,
    curbZone: Readonly<CurbZoneVisual>,
    troubles: readonly ActiveTrouble[],
    nightGlowFactor = 0,
  ): void {
    const blinkOn = Math.floor(simTimeSec * 4.8) % 2 === 0;
    this.builtLandmarks?.setNightGlow(nightGlowFactor);

    // Update traffic signal lenses at ~4Hz
    if (Math.abs(simTimeSec - this.lastSignalUpdateSec) >= 0.25) {
      this.lastSignalUpdateSec = simTimeSec;
      for (let i = 0; i < this.signalEntries.length; i += 1) {
        const entry = this.signalEntries[i]!;
        const node = this.graph.nodes[entry.nodeIndex]!;
        const edge = this.graph.edges[entry.edgeIndex]!;
        const aspect = evaluateSignalAspect(node, edge, simTimeSec);
        const col =
          aspect === 'green'
            ? this.colorGreen
            : aspect === 'yellow'
              ? this.colorYellow
              : this.colorRed;
        this.signalLensMesh.setColorAt(i, col);
      }
      if (this.signalLensMesh.instanceColor) {
        this.signalLensMesh.instanceColor.needsUpdate = true;
      }
    }

    // Update NPC meshes from pre-allocated render buffer (zero allocations)
    let carIdx = 0;
    let heavyIdx = 0;
    let shadowIdx = 0;
    let leftBlinkIdx = 0;
    let rightBlinkIdx = 0;
    let brakeIdx = 0;

    const npcCount = Math.min(npcs.count, MAX_NPC_SLOTS);
    for (let i = 0; i < npcCount; i += 1) {
      const px = npcs.posX[i] ?? 0;
      const py = npcs.posY[i] ?? 0.75;
      const pz = npcs.posZ[i] ?? 0;
      const yaw = npcs.yawRad[i] ?? 0;
      const roll = npcs.rollOffsetRad[i] ?? 0;
      const len = npcs.lengthM[i] ?? 4.3;
      const wid = npcs.widthM[i] ?? 1.85;
      const hgt = npcs.heightM[i] ?? 1.48;
      const arch = npcs.archetypeCode[i] ?? 0;
      const blink = npcs.blinkerCode[i] ?? 0;
      const brake = (npcs.brakeOn[i] ?? 0) === 1;
      const colorHex = npcs.colorHex[i] ?? 0x94a3b8;

      this.dummyEuler.set(0, yaw, roll);
      this.dummyQuat.setFromEuler(this.dummyEuler);
      this.dummyColor.setHex(colorHex);

      if (arch === 1) {
        // Heavy SEPTA bus / delivery truck
        this.dummyPos.set(px, py, pz);
        this.dummyScale.set(wid, hgt, len);
        this.dummyMat.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
        this.npcHeavyMesh.setMatrixAt(heavyIdx, this.dummyMat);
        this.npcHeavyMesh.setColorAt(heavyIdx, this.dummyColor);
        heavyIdx += 1;
      } else {
        // Standard / lane-changer / double-parked / hesitant car
        this.dummyPos.set(px, py - hgt * 0.14, pz);
        this.dummyScale.set(wid, hgt, len);
        this.dummyMat.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
        this.npcCarMesh.setMatrixAt(carIdx, this.dummyMat);
        this.npcCarMesh.setColorAt(carIdx, this.dummyColor);

        this.dummyPos.set(px, py + hgt * 0.28, pz);
        this.dummyScale.set(wid, hgt, len);
        this.dummyMat.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
        this.npcCarCabinMesh.setMatrixAt(carIdx, this.dummyMat);
        carIdx += 1;
      }

      // Soft grounding blob shadow for every NPC
      this.dummyEuler.set(0, yaw, 0);
      this.dummyQuat.setFromEuler(this.dummyEuler);
      this.dummyPos.set(px, 0.032, pz);
      this.dummyScale.set(wid * 1.38, 1, len * 1.18);
      this.dummyMat.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
      this.npcShadowMesh.setMatrixAt(shadowIdx, this.dummyMat);
      shadowIdx += 1;

      // Forward/right basis from yaw (-Z forward)
      const fx = -Math.sin(yaw);
      const fz = -Math.cos(yaw);
      const rx = Math.cos(yaw);
      const rz = -Math.sin(yaw);
      // Place the lens centers on the rear face. A proportional inset can
      // bury the entire 18 cm lens inside a long bus.
      const rearX = px - fx * (len * 0.5);
      const rearZ = pz - fz * (len * 0.5);

      if (blinkOn && (blink === 1 || blink === 3)) {
        this.dummyPos.set(
          rearX - rx * (wid * 0.44),
          Math.max(0.55, py * 0.8),
          rearZ - rz * (wid * 0.44),
        );
        this.dummyScale.set(1, 1, 1);
        this.dummyMat.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
        this.npcBlinkLeftMesh.setMatrixAt(leftBlinkIdx, this.dummyMat);
        leftBlinkIdx += 1;
      }
      if (blinkOn && (blink === 2 || blink === 3)) {
        this.dummyPos.set(
          rearX + rx * (wid * 0.44),
          Math.max(0.55, py * 0.8),
          rearZ + rz * (wid * 0.44),
        );
        this.dummyScale.set(1, 1, 1);
        this.dummyMat.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
        this.npcBlinkRightMesh.setMatrixAt(rightBlinkIdx, this.dummyMat);
        rightBlinkIdx += 1;
      }
      if (brake) {
        this.dummyPos.set(
          px - fx * (len * 0.51),
          Math.max(0.58, py * 0.85),
          pz - fz * (len * 0.51),
        );
        this.dummyScale.set(wid * 0.65, 1, 1);
        this.dummyMat.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
        this.npcBrakeMesh.setMatrixAt(brakeIdx, this.dummyMat);
        brakeIdx += 1;
      }
    }

    this.npcCarMesh.count = carIdx;
    this.npcCarCabinMesh.count = carIdx;
    this.npcHeavyMesh.count = heavyIdx;
    this.npcShadowMesh.count = shadowIdx;
    this.npcBlinkLeftMesh.count = leftBlinkIdx;
    this.npcBlinkRightMesh.count = rightBlinkIdx;
    this.npcBrakeMesh.count = brakeIdx;

    this.npcCarMesh.instanceMatrix.needsUpdate = true;
    if (this.npcCarMesh.instanceColor) this.npcCarMesh.instanceColor.needsUpdate = true;
    this.npcCarCabinMesh.instanceMatrix.needsUpdate = true;
    this.npcHeavyMesh.instanceMatrix.needsUpdate = true;
    if (this.npcHeavyMesh.instanceColor) this.npcHeavyMesh.instanceColor.needsUpdate = true;
    this.npcShadowMesh.instanceMatrix.needsUpdate = true;
    this.npcBlinkLeftMesh.instanceMatrix.needsUpdate = true;
    this.npcBlinkRightMesh.instanceMatrix.needsUpdate = true;
    this.npcBrakeMesh.instanceMatrix.needsUpdate = true;

    // 3D Floor Navigation Chevrons
    const chevCount = nav3dEnabled ? Math.min(guidePoints.length, MAX_CHEVRONS) : 0;
    for (let i = 0; i < chevCount; i += 1) {
      const pt = guidePoints[i]!;
      this.dummyEuler.set(0, pt.yawRad, 0);
      this.dummyQuat.setFromEuler(this.dummyEuler);
      this.dummyPos.set(pt.x, 0.055, pt.z);
      const pulse = 0.92 + 0.1 * Math.sin(simTimeSec * 5.0 - i * 0.6);
      this.dummyScale.set(pulse, 1, pulse);
      this.dummyMat.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
      this.chevronMesh.setMatrixAt(i, this.dummyMat);
      this.chevronMesh.setColorAt(i, pt.brakingHint ? this.colorNavBrake : this.colorNavNormal);
    }
    this.chevronMesh.count = chevCount;
    this.chevronMesh.instanceMatrix.needsUpdate = true;
    if (this.chevronMesh.instanceColor) this.chevronMesh.instanceColor.needsUpdate = true;

    // Curb zone highlight
    this.curbGroup.visible = curbZone.active;
    if (curbZone.active) {
      this.curbGroup.position.set(curbZone.x, 0, curbZone.z);
      this.curbGroup.rotation.y = curbZone.yawRad;
      this.curbGroup.scale.set(curbZone.widthM, 1, curbZone.lengthM);
      const pulseAlpha = 0.25 + 0.14 * Math.sin(simTimeSec * 4.5);
      const isPickup = curbZone.purpose === 'pickup';
      this.curbMat.color.setHex(isPickup ? 0x38bdf8 : 0x10b981);
      this.curbMat.opacity = pulseAlpha;
      this.curbRingMat.color.setHex(isPickup ? 0x7dd3fc : 0x34d399);
    }

    // Active trouble barricades
    const tCount = Math.min(troubles.length, MAX_TROUBLE_PROPS);
    for (let i = 0; i < tCount; i += 1) {
      const tr = troubles[i]!;
      this.dummyEuler.set(0, tr.yawRad, 0);
      this.dummyQuat.setFromEuler(this.dummyEuler);
      this.dummyPos.set(tr.worldPos.x, 0.48, tr.worldPos.z);
      this.dummyScale.set(1, 1, 1);
      this.dummyMat.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
      this.troubleBarricadeMesh.setMatrixAt(i, this.dummyMat);

      this.dummyPos.set(tr.worldPos.x, 1.15, tr.worldPos.z);
      this.troubleBeaconMesh.setMatrixAt(i, this.dummyMat);
      this.troubleBeaconMesh.setColorAt(
        i,
        blinkOn ? (tr.kind === 'accident' ? this.colorRed : this.colorAmber) : this.colorOff,
      );
    }
    this.troubleBarricadeMesh.count = tCount;
    this.troubleBeaconMesh.count = tCount;
    this.troubleBarricadeMesh.instanceMatrix.needsUpdate = true;
    this.troubleBeaconMesh.instanceMatrix.needsUpdate = true;
    if (this.troubleBeaconMesh.instanceColor) {
      this.troubleBeaconMesh.instanceColor.needsUpdate = true;
    }
  }

  dispose(): void {
    this.builtLandmarks?.dispose();
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
