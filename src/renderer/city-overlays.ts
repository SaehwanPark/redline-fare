import { StreetRange } from './street-range';
import { TIME_STAGE_META } from '../shared/time-cycle';
import { riverPlane } from './quay';
import { waitingPlaces } from './boarding';
import { WaitingPassenger } from './waiting-passenger';
import { lawn } from './civic-ground';
import { shopApron } from './plaza';
import { buildSkyline } from './city-skyline';
import { riverFinish } from './riverfront';
import * as THREE from 'three';
import type {
  ActiveTrouble,
  CurbZoneVisual,
  NavGuideWaypoint,
  NpcRenderBuffer,
} from '../shared/phase2-types';
import type { PoleSnapshot } from '../shared/types';
import type { RoadGraph } from '../shared/road-graph';
import type { WorldLayout } from '../shared/world-layout';
import { CurbMarker } from './curb-marker';
import { designBlocks, plinth } from './block-design';
import { BodyReflections } from './body-reflection';
import { buildFacades } from './facades';
import { buildLandmarks, type BuiltLandmarks } from './landmarks';
import type { NearbyInstances } from './nearby-instances';
import { buildStreetscape } from './streetscape';
import { buildShopfronts } from './shopfronts';
import { buildRoadway } from './roadway';
import { TrafficSignals } from './traffic-signals';
import { riverNormals } from './textures';
import type { CitySky } from './city-sky';
import { TrafficModels } from './traffic-models';

const MAX_CHEVRONS = 64;
const MAX_TROUBLE_PROPS = 8;

/**
 * Instanced overlays for the mini city and full city pack:
 * - City buildings & raised sidewalks
 * - Traffic signals driven by deterministic signal phases
 * - 5 NPC vehicle archetypes (sedan/heavy instanced meshes + blob shadows + turn/brake/hazard indicators)
 * - 3D translucent floor guide chevrons (with braking-hint tinting)
 * - Active pickup/dropoff curb zone and roadside marker
 * - Active trouble barricades / warning lights
 * Zero allocations inside update().
 */
export class CityOverlays {
  readonly group = new THREE.Group();
  readonly reflections?: BodyReflections;
  private readonly disposables: Array<{ dispose: () => void }> = [];
  private readonly signals: TrafficSignals;

  private readonly streetLights?: ReturnType<typeof buildStreetscape>;
  private readonly range: StreetRange;
  private readonly nearby: NearbyInstances[];
  private readonly waves?: THREE.Texture;
  private readonly traffic = new TrafficModels(this.group);

  private readonly chevronMesh: THREE.InstancedMesh;
  private readonly troubleBarricadeMesh: THREE.InstancedMesh;
  private readonly troubleBeaconMesh: THREE.InstancedMesh;

  private readonly passenger?: WaitingPassenger;
  private readonly curb = new CurbMarker(this.group);
  private readonly facades: ReturnType<typeof buildFacades>;
  private readonly builtLandmarks: BuiltLandmarks | null;

  private readonly dummyPos = new THREE.Vector3();
  private readonly dummyScale = new THREE.Vector3(1, 1, 1);
  private readonly dummyQuat = new THREE.Quaternion();
  private readonly dummyEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly dummyMat = new THREE.Matrix4();
  private readonly dummyColor = new THREE.Color();
  private readonly colorRed = new THREE.Color(0xef4444);
  private readonly colorNavNormal = new THREE.Color(0x38bdf8);
  private readonly colorNavBrake = new THREE.Color(0xf97316);
  private readonly colorAmber = new THREE.Color(0xf59e0b);
  private readonly colorOff = new THREE.Color(0x334155);

  constructor(
    graph: RoadGraph,
    layout?: WorldLayout,
    useNodes = true,
    horizon = new THREE.Color(0xdbeafe),
  ) {
    if (layout?.street)
      this.passenger = new WaitingPassenger(this.group, waitingPlaces(graph, layout));
    const blocks = designBlocks(graph);
    if (layout?.street && useNodes) this.reflections = new BodyReflections(layout, blocks);
    this.facades = buildFacades(blocks, useNodes, !!layout?.landmarks?.length);
    this.group.add(this.facades.walls);
    this.disposables.push(this.facades);
    this.range = new StreetRange(useNodes);
    this.signals = new TrafficSignals(
      graph,
      this.group,
      !!layout?.landmarks?.length,
      layout?.street?.signals,
      this.range,
    );

    // 0. World Water (Schuylkill River), Parks, Road Deck (clean bridges & curves), & Potholes
    if (layout?.waterZones && layout.waterZones.length > 0) {
      this.waves = riverNormals();
      const river = layout.waterZones[0]!;
      const surface = layout.street?.rivers[0];
      const bounded = surface && layout.waterZones.length === 1;
      const wGeom = bounded
        ? riverPlane(river, surface.cells)
        : new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI * 0.5);
      const night = this.facades.night;
      const banks =
        layout.waterZones.length === 1 && river.yawRad === 0 && layout.landmarks?.length;
      if (banks && night)
        buildSkyline(this.group, layout.halfExtentM, river, horizon, night, this.disposables);
      const wMat =
        banks && night && surface
          ? riverFinish(layout, river, this.waves, horizon, night, this.disposables)
          : new THREE.MeshStandardMaterial({
              normalMap: this.waves,
              normalScale: new THREE.Vector2(0.21, 0.42),
              color: 0xffffff,
              roughness: 0.276,
              metalness: 0.144,
            });
      const wMesh = new THREE.InstancedMesh(wGeom, wMat, layout.waterZones.length);
      for (let i = 0; i < layout.waterZones.length; i += 1) {
        const wz = layout.waterZones[i]!;
        this.dummyEuler.set(0, wz.yawRad, 0);
        this.dummyQuat.setFromEuler(this.dummyEuler);
        // Within the masonry the water surface occludes road light
        // decals (up to 42 mm). Never lift an uncut plane over a road.
        this.dummyPos.set(wz.x, bounded ? 0.069 : 0.005, wz.z);
        this.dummyScale.set(wz.halfWidthX * 2, 1, wz.halfLengthZ * 2);
        this.dummyMat.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
        wMesh.setMatrixAt(i, this.dummyMat);
        this.dummyColor.setHex(wz.colorHex).lerp(new THREE.Color(0x326078), 0.92);
        wMesh.setColorAt(i, this.dummyColor);
      }
      wMesh.instanceMatrix.needsUpdate = true;
      if (wMesh.instanceColor) wMesh.instanceColor.needsUpdate = true;
      this.group.add(wMesh);
      this.disposables.push(wGeom, wMat, wMesh, this.waves);
    }

    if (layout?.parkZones && layout.parkZones.length > 0) {
      const pGeom = new THREE.PlaneGeometry(1, 1);
      pGeom.rotateX(-Math.PI * 0.5);
      const grass = layout.landmarks?.length && useNodes;
      const pMat = grass
        ? lawn(this.disposables)
        : new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94 });
      const pMesh = new THREE.InstancedMesh(pGeom, pMat, layout.parkZones.length);
      for (let i = 0; i < layout.parkZones.length; i += 1) {
        const pk = layout.parkZones[i]!;
        this.dummyEuler.set(0, pk.yawRad, 0);
        this.dummyQuat.setFromEuler(this.dummyEuler);
        this.dummyPos.set(pk.x, 0.008, pk.z);
        this.dummyScale.set(pk.halfWidthX * 2, 1, pk.halfLengthZ * 2);
        this.dummyMat.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
        pMesh.setMatrixAt(i, this.dummyMat);
        this.dummyColor.setHex(pk.colorHex).lerp(new THREE.Color(0x6c7c3d), 0.85);
        if (!grass) pMesh.setColorAt(i, this.dummyColor);
      }
      pMesh.instanceMatrix.needsUpdate = true;
      if (pMesh.instanceColor) pMesh.instanceColor.needsUpdate = true;
      pMesh.receiveShadow = true;
      this.group.add(pMesh);
      this.disposables.push(pGeom, pMat, pMesh);
    }

    this.nearby = buildRoadway(
      graph,
      this.group,
      this.disposables,
      layout,
      !!layout?.landmarks?.length && useNodes,
      this.range,
    );

    // 0b. Iconic Landmarks
    if (layout?.landmarks && layout.landmarks.length > 0) {
      this.builtLandmarks = buildLandmarks(layout.landmarks, this.facades.night);
      this.group.add(this.builtLandmarks.group);
    } else {
      this.builtLandmarks = null;
    }

    if (layout?.landmarks?.length) {
      this.nearby.push(
        buildShopfronts(blocks, this.group, this.disposables, this.facades.night, this.range),
      );
      this.streetLights = buildStreetscape(
        graph,
        layout,
        this.group,
        this.disposables,
        useNodes,
        this.range,
      );
      this.nearby.push(...this.streetLights.layers);
    }

    // Raised sidewalks and cornices.
    const blockCount = graph.buildings.length;
    if (blockCount > 0) {
      const sidewalkGeom = new THREE.BoxGeometry(1, plinth.height, 1);
      const sidewalkMat =
        useNodes && layout?.landmarks?.length
          ? shopApron(graph.buildings, sidewalkGeom, this.disposables)
          : new THREE.MeshStandardMaterial({ color: 0x9f9c97, roughness: 0.92 });
      const sidewalkMesh = new THREE.InstancedMesh(sidewalkGeom, sidewalkMat, blockCount);
      sidewalkMesh.receiveShadow = true;

      const trimGeom = new THREE.BoxGeometry(1, 0.55, 1);
      const trimMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
      const trimMesh = new THREE.InstancedMesh(trimGeom, trimMat, blockCount);

      for (let i = 0; i < blockCount; i += 1) {
        const b = graph.buildings[i]!;
        // Sidewalk plinth slightly wider than building footprint
        this.dummyPos.set(b.centerX, plinth.height / 2, b.centerZ);
        this.dummyEuler.set(0, b.yawRad ?? 0, 0);
        this.dummyQuat.setFromEuler(this.dummyEuler);
        this.dummyScale.set(
          (b.halfWidthX + plinth.depth) * 2,
          1,
          (b.halfLengthZ + plinth.depth) * 2,
        );
        this.dummyMat.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
        sidewalkMesh.setMatrixAt(i, this.dummyMat);

        this.dummyPos.set(b.centerX, b.heightM + 0.25, b.centerZ);
        this.dummyScale.set(b.halfWidthX * 2 + 0.8, 1, b.halfLengthZ * 2 + 0.8);
        this.dummyMat.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
        trimMesh.setMatrixAt(i, this.dummyMat);
        this.dummyColor.setHex(b.trimColorHex);
        trimMesh.setColorAt(i, this.dummyColor);
      }
      sidewalkMesh.instanceMatrix.needsUpdate = true;
      trimMesh.instanceMatrix.needsUpdate = true;
      if (trimMesh.instanceColor) trimMesh.instanceColor.needsUpdate = true;
      this.group.add(sidewalkMesh, trimMesh);
      this.disposables.push(sidewalkMesh, trimMesh, sidewalkGeom, sidewalkMat, trimGeom, trimMat);
    }

    const chevGeom = streetChevron();
    const chevMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.82,
      vertexColors: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.chevronMesh = new THREE.InstancedMesh(chevGeom, chevMat, MAX_CHEVRONS);
    // WebGPU builds its instance shader on the first frame, which can
    // precede any active route or incident on a normal startup.
    this.chevronMesh.setColorAt(0, this.colorNavNormal);
    this.chevronMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.chevronMesh.frustumCulled = false;
    this.chevronMesh.count = 0;
    this.group.add(this.chevronMesh);
    this.disposables.push(chevGeom, chevMat, this.chevronMesh);

    // 6. Active Trouble Barricades + Flashing Warning Beacons
    const barGeom = new THREE.BoxGeometry(3.2, 0.95, 0.6);
    const barMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.6 });
    this.troubleBarricadeMesh = new THREE.InstancedMesh(barGeom, barMat, MAX_TROUBLE_PROPS);
    this.troubleBarricadeMesh.count = 0;

    const tBeaconGeom = new THREE.BoxGeometry(1.4, 0.35, 0.4);
    const tBeaconMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    this.troubleBeaconMesh = new THREE.InstancedMesh(tBeaconGeom, tBeaconMat, MAX_TROUBLE_PROPS);
    this.troubleBeaconMesh.setColorAt(0, this.colorOff);
    this.troubleBeaconMesh.count = 0;

    this.group.add(this.troubleBarricadeMesh, this.troubleBeaconMesh);
    this.disposables.push(
      this.troubleBarricadeMesh,
      this.troubleBeaconMesh,
      barGeom,
      barMat,
      tBeaconGeom,
      tBeaconMat,
    );
  }

  coatTraffic(sky: CitySky) {
    this.traffic.coat(sky);
  }

  update(
    x: number,
    z: number,
    simTimeSec: number,
    npcs: Readonly<NpcRenderBuffer>,
    guidePoints: readonly NavGuideWaypoint[],
    nav3dEnabled: boolean,
    curbZone: Readonly<CurbZoneVisual>,
    troubles: readonly ActiveTrouble[],
    nightGlowFactor = 0,
    poles?: PoleSnapshot,
    clockHour = TIME_STAGE_META.midday.clockStartHour,
    sky?: THREE.Color,
  ): void {
    this.range.center.set(x, z);
    for (let i = 0; i < this.nearby.length; i++) this.nearby[i]!.update(x, z, simTimeSec, poles);
    if (this.waves) this.waves.offset.y = simTimeSec * 0.012;
    const blinkOn = Math.floor(simTimeSec * 4.8) % 2 === 0;
    this.streetLights?.update(nightGlowFactor, poles);
    this.facades.update(nightGlowFactor, sky);
    this.builtLandmarks?.update(nightGlowFactor, clockHour);

    this.signals.update(x, z, simTimeSec, poles);
    this.traffic.update(npcs, blinkOn, nightGlowFactor);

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

    this.curb.update(curbZone, x, z, simTimeSec);
    this.passenger?.update(curbZone, x, z, simTimeSec, nightGlowFactor);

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
    this.passenger?.dispose();
    this.curb.dispose();
    this.signals.dispose();
    this.traffic.dispose();
    this.builtLandmarks?.dispose();
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}

// Keep a thin, darker outer rim on bright road patches. The centre uses
// the original six corners. The tint still comes from the one instance
// buffer so both the sky-blue turn and braking cue fit in one draw.
function streetChevron() {
  const points = [
    0, 1.35, 1.2, -0.55, 0.65, -0.55, 0, 0.45, -0.65, -0.55, -1.2, -0.55, 0, 1.57, 1.407, -0.66,
    0.58, -0.66, 0, 0.221, -0.58, -0.66, -1.407, -0.66,
  ];
  const xyz: number[] = [],
    rgb: number[] = [];
  const index = [0, 1, 2, 2, 3, 0, 0, 3, 4, 4, 5, 0];
  for (let i = 0; i < 18; i++) {
    const j = i < 6 ? i : i - 6;
    xyz.push(points[j * 2]!, 0, -points[j * 2 + 1]!);
    const intensity = i < 6 ? 1 : 0.042;
    rgb.push(intensity, intensity, intensity);
    if (i >= 6) continue;
    const next = (i + 1) % 6;
    index.push(i + 6, next + 6, next + 12, next + 12, i + 12, i + 6);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  geo.setIndex(index);
  return geo;
}
