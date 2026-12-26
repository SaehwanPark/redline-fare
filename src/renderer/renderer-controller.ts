import { carId } from '../shared/fleet';
import { MediaSlot, modelFor } from '../shared/vehicle-media';
import type { VehicleParts } from './vehicle-parts';
import { OpponentWheels } from './opponent-wheels';
import { OpponentShadows } from './opponent-shadows';
import { type CircuitOpponent, createOpponent, type RivalView } from './circuit-opponent';
import { SunShadow } from './sun-shadow';
import { practiceGates } from './circuit-practice';
import type { Section } from '../shared/circuit/practice';
import { GuideMarks } from './circuit-guide';
import type { CornerGuide } from '../shared/circuit/guide';
import { GhostCar } from './circuit-ghost';
import type { GhostPlayback } from '../shared/circuit/ghost';
import { TrackPosition } from '../shared/circuit/track';
import * as THREE from 'three';
import type {
  ActiveTrouble,
  CurbZoneVisual,
  NavGuideWaypoint,
  NpcRenderBuffer,
  TimeOfDay,
} from '../shared/phase2-types';
import type { GraphicsPreset } from '../shared/driver-settings';
import type { VehiclePreset } from '../shared/presets';
import type { RoadGraph } from '../shared/road-graph';
import { TIME_STAGE_META } from '../shared/time-cycle';
import type { RenderPerfStats, VehicleSnapshot } from '../shared/types';
import type { WorldLayout } from '../shared/world-layout';
import { DriverView } from './driver-view';
import { LaunchCamera } from './launch-camera';
import { ChaseCameraRig } from './camera-rig';
import { CitySky } from './city-sky';
import { CityOverlays } from './city-overlays';
import { createActiveRenderer, DrsController, type ActiveRenderer } from './create-renderer';
import { dippedBeam, VehicleLights } from './light-pools';
import { PerfStatsTracker } from './perf-stats';
import { buildWhiteboxScene, type BuiltWhiteboxScene } from './scene-builder';
import { updateSignalLights } from './vehicle-rig';
import { SkidMarkPool } from './skid-marks';

export interface CityRenderInput {
  readonly npcs: Readonly<NpcRenderBuffer>;
  readonly guidePoints: readonly NavGuideWaypoint[];
  readonly nav3dEnabled: boolean;
  readonly curbZone: Readonly<CurbZoneVisual>;
  readonly troubles: readonly ActiveTrouble[];
  readonly timeOfDay?: TimeOfDay;
  readonly titleTime?: number;
}

/**
 * Facade managing Three.js rendering, interpolated vehicle pose with isolated visual pitch/roll
 * exaggeration, velocity-aligned camera, skid marks, DRS, and perf stats.
 * Never imports physics, audio, hud, or core.
 */
export class RendererController {
  private readonly media = new MediaSlot<VehicleParts>(() => {
    if (!this.ghostCar) return;
    const updated = new GhostCar(this.built.vehicle, this.built.scene);
    this.ghostCar.dispose();
    this.ghostCar = updated;
  });
  private readonly container: HTMLElement;
  private readonly renderer: ActiveRenderer;
  private readonly built: BuiltWhiteboxScene;
  private readonly cityOverlays: CityOverlays | null;
  private readonly cameraRig: ChaseCameraRig;
  readonly launch = new LaunchCamera();
  readonly view: DriverView;
  private readonly skidMarks: SkidMarkPool;
  private readonly drs: DrsController;
  private readonly perf: PerfStatsTracker;

  private readonly interpPos = new THREE.Vector3();
  private readonly interpQuat = new THREE.Quaternion();
  private readonly prevQuat = new THREE.Quaternion();
  private readonly currQuat = new THREE.Quaternion();
  private readonly tiltEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly coneDummyPos = new THREE.Vector3();
  private readonly coneDummyQuat = new THREE.Quaternion();
  private readonly coneDummyScale = new THREE.Vector3(1, 1, 1);
  private readonly coneDummyMat = new THREE.Matrix4();

  private readonly targetSkyColor = new THREE.Color(0xdbeafe);
  private readonly targetFogColor = new THREE.Color(0xdbeafe);
  private readonly targetSunColor = new THREE.Color(0xfffbeb);
  private readonly targetHemiSkyColor = new THREE.Color(0xf8fafc);
  private readonly targetHemiGroundColor = new THREE.Color(0x64748b);
  private readonly currentSkyColor = new THREE.Color(0xdbeafe);
  guide: Readonly<CornerGuide> | null = null;
  private readonly marks?: GuideMarks;
  private readonly headlights?: THREE.SpotLight;
  private readonly lights: VehicleLights | null;
  private readonly sky: CitySky | null;
  private readonly shadow = new SunShadow();
  private readonly sunlight = new THREE.Vector3(35, 68, 32);
  private glow = 0;
  private readonly targetSunlight = new THREE.Vector3();
  private lightStage: TimeOfDay | undefined;

  private constructor(
    container: HTMLElement,
    renderer: ActiveRenderer,
    built: BuiltWhiteboxScene,
    cityOverlays: CityOverlays | null,
    preset: VehiclePreset,
    private readonly road?: TrackPosition,
    private readonly radius = 0.317,
  ) {
    this.container = container;
    this.renderer = renderer;
    this.built = built;
    this.cityOverlays = cityOverlays;
    if (road) {
      this.marks = new GuideMarks(built.scene);
      this.headlights = dippedBeam();
      built.scene.add(this.headlights, this.headlights.target);
    }
    this.lights = cityOverlays ? new VehicleLights(cityOverlays.group, built.quayBeam) : null;
    this.sky =
      (cityOverlays || road) && renderer.backendName !== 'WebGL2'
        ? new CitySky(built.scene, renderer, !!road)
        : null;
    this.view = new DriverView(built, preset);
    const { skyline, vehicle } = built;
    const reflections = cityOverlays?.reflections;
    const sky = this.sky;
    if (sky) cityOverlays?.coatTraffic(sky);
    // Replace the baked street probe with diffuse skylight. Preserve the
    // blue hatch against the road during the sunset lighting transition.
    if (reflections && sky)
      vehicle.coat((glass) => reflections.finish(glass, sky), sky.ambient.mul(2.27));
    if (skyline && sky) vehicle.coat((glass) => skyline.finish(glass, sky), sky.ambient);
    this.cameraRig = new ChaseCameraRig(
      Math.max(container.clientWidth, 1) / Math.max(container.clientHeight, 1),
      !!road,
      built.clearance,
    );
    this.skidMarks = new SkidMarkPool();
    this.drs = new DrsController();
    this.perf = new PerfStatsTracker();

    // Attach world-space wheels, blob shadow, and skid mark pool once
    this.built.scene.add(this.built.vehicle.blobShadow, this.built.vehicle.tyreShadows);
    for (const pivot of this.built.vehicle.wheelPivots) {
      this.built.scene.add(pivot);
    }
    this.built.scene.add(this.skidMarks.mesh);
    if (this.cityOverlays) {
      this.built.scene.add(this.cityOverlays.group);
    }

    window.addEventListener('resize', this.handleResize);
    this.loadVehicle(preset);
  }

  private loadVehicle(preset: Readonly<VehiclePreset>) {
    this.launch.skip();
    this.cameraRig.setVehicle(preset);
    const id = carId(preset);
    const media = modelFor(id);
    if (!media) return;
    void this.media.replace(async (signal) => {
      const { prepareVehicle } = await import('./vehicle-parts');
      signal.throwIfAborted();
      return prepareVehicle(media, this.built.vehicle, this.renderer, signal, id);
    });
  }

  static async create(
    container: HTMLElement,
    layout: WorldLayout,
    initialPreset: VehiclePreset,
    roadGraph?: RoadGraph,
  ): Promise<RendererController> {
    // Load the optional mesh generator before acquiring a GPU context. A
    // failed circuit request can then return to the menu without a canvas.
    const coachwork = initialPreset.track?.model
      ? (await import('./track-body')).trackBody
      : undefined;
    const renderer = await createActiveRenderer(container);
    const built = buildWhiteboxScene(layout, initialPreset, renderer.backendName, coachwork);
    const cityOverlays = roadGraph
      ? new CityOverlays(roadGraph, layout, renderer.backendName !== 'WebGL2', built.fog.color)
      : null;
    return new RendererController(
      container,
      renderer,
      built,
      cityOverlays,
      initialPreset,
      layout.circuit
        ? new TrackPosition(
            layout.circuit,
            layout.circuit.points.findIndex((p) => p === layout.spawnPos),
          )
        : undefined,
      initialPreset.wheelRadiusM,
    );
  }

  private gates?: ReturnType<typeof practiceGates>;
  markPractice(section: Section) {
    if (!this.road) return;
    this.gates?.dispose();
    this.gates = practiceGates(this.road.track, section, this.built.scene);
  }
  private rivalShadows?: OpponentShadows;
  private rivalWheels?: OpponentWheels;
  private readonly rivals: CircuitOpponent[] = [];
  async showField(cars: readonly RivalView[]) {
    this.rivalShadows = new OpponentShadows(this.built.scene, cars.length - 1);
    const pass = this.road?.track.id === 'haruna';
    for (let i = 1; i < cars.length; i++) {
      const other = cars[i]!;
      this.rivals.push(
        await createOpponent(
          this.built.scene,
          other,
          i - 1,
          pass && this.circuitTime !== 'midday',
          pass && other.spec.name !== cars[0]!.spec.name,
        ),
      );
    }
    this.rivalWheels = new OpponentWheels(this.built.scene, this.rivals);
  }
  private ghostCar: GhostCar | null = null;
  private playback: GhostPlayback | null = null;
  followGhost(view: GhostPlayback) {
    this.playback = view;
    this.ghostCar ??= new GhostCar(this.built.vehicle, this.built.scene);
  }
  circuitTime: TimeOfDay = 'midday';
  get hoodView() {
    return this.view.mode === 'hood';
  }
  set hoodView(enabled: boolean) {
    void this.view.select(enabled ? 'hood' : 'chase');
  }
  get closeView() {
    return !this.watched && this.view.mode !== 'chase';
  }
  private watched: RivalView | undefined;
  private readonly followPos = new THREE.Vector3();
  private readonly followQuat = new THREE.Quaternion();
  watchFinisher(slot: number, player: Readonly<VehicleSnapshot>) {
    const target = this.rivals[slot - 1]?.car;
    if (target === this.watched) return;
    this.watched = target;
    this.cameraRig.resetToSnapshot(target?.state ?? player);
  }
  get spectator() {
    return this.watched?.state;
  }
  get stats() {
    return this.perf.stats;
  }
  getDomElement(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  afterSubmission() {
    return this.renderer.afterSubmission?.();
  }

  applyPresetVisuals(preset: Readonly<VehiclePreset>): void {
    this.media.clear();
    this.view.changeCar(preset);
    this.built.vehicle.applyDimensions(preset);
    this.built.vehicle.bodyMat.color.setHex(preset.bodyColorHex);
    this.loadVehicle(preset);
    this.skidMarks.clear();
  }

  setReducedMotion(enabled: boolean) {
    this.cameraRig.reduceMotion = enabled;
    if (this.cameraRig.reduced) this.launch.skip();
  }

  beginLaunch(snapshot: Readonly<VehicleSnapshot>) {
    if (
      !this.cameraRig.reduced &&
      this.view.mode === 'chase' &&
      !this.view.rear &&
      !this.rivals.length &&
      snapshot.speedKmh < 0.5
    )
      this.launch.begin(this.built.vehicle.footprint.y * 0.5);
  }

  resetVisuals(snapshot: Readonly<VehicleSnapshot>): void {
    this.launch.restore(this.cameraRig.camera);
    this.launch.skip();
    this.media.retry();
    this.watched = undefined;
    this.skidMarks.clear();
    if (this.road) {
      let best = Infinity;
      const points = this.road.track.points,
        pos = snapshot.position;
      for (let i = 0; i < points.length; i++) {
        const p = points[i]!,
          d = (p.x - pos.x) ** 2 + (p.y - pos.y) ** 2 + (p.z - pos.z) ** 2;
        if (d < best) {
          best = d;
          this.road.index = i;
        }
      }
    }
    this.cameraRig.resetToSnapshot(snapshot);
  }

  setGraphics(preset: GraphicsPreset): void {
    this.drs.setPreset(preset, this.renderer);
    this.built.sunLight.castShadow = preset !== 'performance';
  }

  renderFrame(
    snapshot: Readonly<VehicleSnapshot>,
    alpha: number,
    frameDtSec: number,
    frameMs: number,
    physicsMs: number,
    conePositions: Float32Array,
    coneRotations: Float32Array,
    coneCount: number,
    city?: CityRenderInput,
  ): Readonly<RenderPerfStats> {
    // Interpolate chassis pose between previous and current 120Hz physics ticks
    this.interpPos.set(
      snapshot.prevPosition.x + (snapshot.position.x - snapshot.prevPosition.x) * alpha,
      snapshot.prevPosition.y + (snapshot.position.y - snapshot.prevPosition.y) * alpha,
      snapshot.prevPosition.z + (snapshot.position.z - snapshot.prevPosition.z) * alpha,
    );
    this.prevQuat.set(
      snapshot.prevRotation.x,
      snapshot.prevRotation.y,
      snapshot.prevRotation.z,
      snapshot.prevRotation.w,
    );
    this.currQuat.set(
      snapshot.rotation.x,
      snapshot.rotation.y,
      snapshot.rotation.z,
      snapshot.rotation.w,
    );
    this.interpQuat.slerpQuaternions(this.prevQuat, this.currQuat, alpha);

    const veh = this.built.vehicle;
    veh.root.position.copy(this.interpPos);
    veh.root.quaternion.copy(this.interpQuat);

    // The stiff race cars already pitch and roll with the sprung body.
    // The extra road-car lean would drive the outer fender into the tyre.
    this.tiltEuler.set(
      snapshot.track ? 0 : snapshot.weightTransfer.visualPitchRad,
      0,
      snapshot.track ? 0 : snapshot.weightTransfer.visualRollRad,
    );
    veh.bodyTiltGroup.rotation.copy(this.tiltEuler);
    if (snapshot.track?.hybrid) {
      for (let i = 0; i < veh.vents.length; i++)
        veh.vents[i]!.rotation.x = -snapshot.track.hybrid.ventRad;
    }
    if (veh.wing && snapshot.track?.electric)
      veh.wing.rotation.x = -snapshot.track.electric.wingRad;

    // The finish camera follows a rival without moving the player's body,
    // changing its inputs or streaming the scenery around the wrong car.
    const target = this.watched?.state;
    const focus = target ? this.followPos : this.interpPos;
    const rotation = target ? this.followQuat : this.interpQuat;
    if (target) {
      focus.copy(target.prevPosition).lerp(target.position, alpha);
      this.prevQuat.copy(target.prevRotation);
      this.currQuat.copy(target.rotation);
      rotation.slerpQuaternions(this.prevQuat, this.currQuat, alpha);
    }
    this.built.batches?.update(focus.x, focus.z);
    this.built.forest?.update(focus.x, focus.z);
    const road = this.road?.update(this.interpPos);
    if (road) this.marks?.update(target ? null : this.guide, road, snapshot.speedMs);
    const station = road?.track.points[road.index];
    const roadY = road
      ? veh.circuitShadow!.update(veh.blobShadow, veh.root, road, snapshot.tick === 0)
      : 0;
    if (!road) {
      veh.blobShadow.position.set(this.interpPos.x, 0.035, this.interpPos.z);
      veh.blobShadow.quaternion.setFromEuler(this.tiltEuler.set(0, yawOfQuat(this.interpQuat), 0));
    }

    // Use the rendered road under each wheel only until the first physics sample.
    veh.positionWheels(snapshot.wheels, (!!city || !!road) && snapshot.tick === 0);

    // Phase 0 test box sync
    this.built.testBoxMesh.position.set(
      snapshot.testBoxPosition.x,
      snapshot.testBoxPosition.y,
      snapshot.testBoxPosition.z,
    );
    this.built.testBoxMesh.quaternion.set(
      snapshot.testBoxRotation.x,
      snapshot.testBoxRotation.y,
      snapshot.testBoxRotation.z,
      snapshot.testBoxRotation.w,
    );

    // Instanced destructible cones sync
    const count = Math.min(coneCount, this.built.coneInstances.count);
    for (let i = 0; i < count; i += 1) {
      const pBase = i * 3;
      const rBase = i * 4;
      this.coneDummyPos.set(
        conePositions[pBase] ?? 0,
        conePositions[pBase + 1] ?? 0,
        conePositions[pBase + 2] ?? 0,
      );
      this.coneDummyQuat.set(
        coneRotations[rBase] ?? 0,
        coneRotations[rBase + 1] ?? 0,
        coneRotations[rBase + 2] ?? 0,
        coneRotations[rBase + 3] ?? 1,
      );
      this.coneDummyMat.compose(this.coneDummyPos, this.coneDummyQuat, this.coneDummyScale);
      this.built.coneInstances.setMatrixAt(i, this.coneDummyMat);
    }
    if (count > 0) this.built.coneInstances.instanceMatrix.needsUpdate = true;

    // Skid marks pool
    if (frameDtSec > 0) this.skidMarks.update(snapshot, road ? this.radius : 0);

    // Optional Phase 2/3 city overlays & 4-stage time-of-day lighting cycle
    const timeOfDay: TimeOfDay = city?.timeOfDay ?? this.circuitTime;
    const stageLighting = TIME_STAGE_META[timeOfDay].lighting;
    const blend = this.lightStage === undefined ? 1 : Math.min(1, frameDtSec * 1.4);
    this.glow += (stageLighting.nightGlowFactor - this.glow) * blend;

    updateSignalLights(veh, snapshot, this.glow);
    this.built.batches?.roadside?.(this.glow, this.interpPos, this.rivals[0]?.car.state.position);

    // Convert the palette and sun angles only on stage changes. Keep interpolating from the current light even
    // when a new time stage interrupts an earlier transition.
    if (timeOfDay !== this.lightStage) {
      this.lightStage = timeOfDay;
      this.targetSkyColor.setHex(stageLighting.skyHex);
      this.targetFogColor.setHex(stageLighting.fogHex);
      this.targetSunColor.setHex(stageLighting.sunHex);
      this.targetHemiSkyColor.setHex(stageLighting.hemiSkyHex);
      this.targetHemiGroundColor.setHex(stageLighting.hemiGroundHex);

      const elevation = road && timeOfDay === 'midday' ? 42 : stageLighting.sunElevationDeg;
      const elevRad = (elevation * Math.PI) / 180;
      const azRad = (stageLighting.sunAzimuthDeg * Math.PI) / 180;
      const sunDist = 85;
      this.targetSunlight.set(
        Math.cos(elevRad) * Math.sin(azRad) * sunDist,
        Math.sin(elevRad) * sunDist,
        Math.cos(elevRad) * Math.cos(azRad) * sunDist,
      );
    }

    this.currentSkyColor.lerp(this.targetSkyColor, blend);
    this.built.scene.background = this.currentSkyColor;
    this.built.fog.color.lerp(this.targetFogColor, blend);
    this.built.fog.near += (stageLighting.fogNear - this.built.fog.near) * blend;
    this.built.fog.far += (stageLighting.fogFar - this.built.fog.far) * blend;
    this.built.sunLight.color.lerp(this.targetSunColor, blend);
    this.built.sunLight.intensity +=
      (stageLighting.sunIntensity - this.built.sunLight.intensity) * blend;
    this.built.hemiLight.color.lerp(this.targetHemiSkyColor, blend);
    this.built.hemiLight.groundColor.lerp(this.targetHemiGroundColor, blend);
    this.built.hemiLight.intensity +=
      (stageLighting.hemiIntensity - this.built.hemiLight.intensity) * blend;
    veh.headMat.emissiveIntensity +=
      (stageLighting.headlightIntensity - veh.headMat.emissiveIntensity) * blend;

    this.sunlight.lerp(this.targetSunlight, blend);

    if (this.headlights) {
      const beam = this.headlights;
      beam.intensity = 116 * this.glow ** 3;
      beam.position
        .set(0, 0.19, -veh.footprint.y * 0.49)
        .applyQuaternion(this.interpQuat)
        .add(this.interpPos);
      const surface = veh.blobShadow.quaternion;
      this.built.rear?.update(
        veh.blobShadow.position,
        surface,
        veh.footprint.x,
        veh.footprint.y,
        this.glow,
        snapshot.brakingLightsOn,
      );
      beam.shadow.camera.up.set(0, 1, 0).applyQuaternion(surface);
      beam.target.position.set(0, -0.65, -29).applyQuaternion(surface).add(this.interpPos);
    }
    if (this.cityOverlays && city) {
      this.cityOverlays.reflections?.update(
        this.interpPos.x,
        this.interpPos.z,
        this.glow,
        snapshot.poles,
      );
      this.lights?.update(
        this.glow,
        this.interpPos.x,
        this.interpPos.z,
        yawOfQuat(this.interpQuat),
        veh.footprint.x,
        veh.footprint.y,
        snapshot.brakingLightsOn,
        city.npcs,
      );
      this.cityOverlays.update(
        this.interpPos.x,
        this.interpPos.z,
        city.titleTime ?? snapshot.simTimeSec,
        city.npcs,
        city.guidePoints,
        city.nav3dEnabled,
        city.curbZone,
        city.troubles,
        this.glow,
        snapshot.poles,
        TIME_STAGE_META[timeOfDay].clockStartHour,
        this.currentSkyColor,
      );
    }

    this.shadow.follow(
      this.built.sunLight,
      this.sunlight,
      focus.x,
      target ? focus.y : roadY,
      focus.z,
    );

    let grade = station?.grade ?? 0;
    if (road && station) {
      // Look through the vertical transition, without snapping the camera over a crest.
      const pts = road.track.points;
      const ahead = pts[(road.index + 6) % pts.length]!;
      grade =
        (grade * 0.7 + ahead.grade * 0.3) *
        Math.cos(yawOfQuat(this.interpQuat) - Math.atan2(-station.rz, station.rx));
    }
    this.launch.restore(this.cameraRig.camera);
    // Camera follow
    const driver = !target && city?.titleTime === undefined;
    const rear = driver && this.view.rear;
    const cabin = this.view.display(driver && !rear);
    this.media.current?.animate(cabin, stageLighting.nightGlowFactor > 0, frameDtSec);
    if (city?.titleTime !== undefined)
      this.cameraRig.titleView(this.interpPos, this.interpQuat, city.titleTime);
    else
      this.cameraRig.update(
        target ?? snapshot,
        focus,
        rotation,
        frameDtSec,
        this.watched ? this.watched.loc.track.points[this.watched.loc.index]!.grade : grade,
        !target && this.hoodView,
        snapshot.track ? veh.footprint.y / 2 : undefined,
        rear ? 62 : cabin ? this.view.fov : undefined,
      );
    if (this.launch.active) {
      if (
        !driver ||
        rear ||
        this.view.mode !== 'chase' ||
        snapshot.speedKmh >= 1 ||
        this.cameraRig.reduced
      )
        this.launch.skip();
      else this.launch.show(this.cameraRig.camera, focus, frameDtSec, this.built.clearance);
    }
    if (rear) this.view.lookBack(this.cameraRig.camera, focus, rotation);
    else cabin?.update(this.cameraRig.camera, snapshot, focus, rotation, this.glow);

    if (this.rivalShadows) {
      this.rivalShadows.start();
      for (let i = 0; i < this.rivals.length; i++)
        this.rivals[i]!.update(
          focus,
          alpha,
          this.rivalShadows,
          this.watched?.loc.s ?? road?.s,
          this.glow,
          this.built.rear?.opponent,
        );
      this.rivalShadows.finish();
      this.rivalWheels?.update();
    }
    this.ghostCar?.update(this.playback, this.interpPos, this.cameraRig.camera.position, alpha);
    this.sky?.update(timeOfDay, blend, this.currentSkyColor, this.sunlight, this.cameraRig.camera);

    // DRS update & render
    const drsScale =
      frameDtSec > 0 ? this.drs.update(frameMs, frameDtSec, this.renderer) : this.drs.getScale();
    this.renderer.render(this.built.scene, this.cameraRig.camera);

    return this.perf.record(
      frameMs,
      physicsMs,
      this.renderer.getDrawCalls(),
      this.renderer.getTriangles(),
      drsScale,
      this.renderer.backendName,
    );
  }

  private roadFraction = 1;
  private readonly guideProbe = new THREE.Vector3();
  private screenY(x: number, y: number, z: number) {
    const q = this.guideProbe.set(x, y, z).project(this.cameraRig.camera);
    return Math.abs(q.x) < 0.46 && q.z >= -1 && q.z < 1 && q.y < 1
      ? (1 - q.y) * 0.5 * this.roadFraction
      : 1;
  }
  // Reuse the last rendered camera for the HUD. Keep a clear band above
  // the road and nearby roofs, also on crests in the lower bonnet view.
  adviceHeight() {
    const road = this.road;
    if (!road || !this.guide?.visible || !this.guide.direction) return 22;
    const { points, closed } = road.track;
    let top = 1;
    for (let i = 10; i <= 46; i += 4) {
      const j = road.index + i;
      if (!closed && j >= points.length) break;
      const p = points[j % points.length]!;
      top = Math.min(top, this.screenY(p.x, p.y, p.z));
    }
    for (let i = 0; i < this.rivals.length; i++) {
      const p = this.rivals[i]!.car.state.position;
      top = Math.min(top, this.screenY(p.x, p.y + 1.2, p.z));
    }
    return Math.max(8, Math.min(22, Math.floor(top * 100) - 8));
  }
  private instruments = false;
  setFarChase(far: boolean) {
    this.cameraRig.setFarChase(far);
  }

  reserveInstruments(enabled: boolean) {
    if (this.instruments === enabled) return;
    this.instruments = enabled;
    this.container.classList.toggle('with-instruments', enabled);
    this.handleResize();
  }

  dispose(): void {
    this.container.classList.remove('with-instruments');
    window.removeEventListener('resize', this.handleResize);
    this.headlights?.map?.dispose();
    this.headlights?.dispose();
    this.lights?.dispose();
    this.sky?.dispose();
    this.marks?.dispose();
    this.gates?.dispose();
    this.rivalShadows?.dispose();
    this.rivalWheels?.dispose();
    for (const rival of this.rivals) rival.dispose();
    this.media.dispose();
    this.view.dispose();
    this.ghostCar?.dispose();
    this.skidMarks.dispose();
    this.cityOverlays?.dispose();
    this.built.dispose();
    this.renderer.dispose();
  }

  private readonly handleResize = (): void => {
    const w = Math.max(this.container.clientWidth, 1);
    const h = Math.max(this.container.clientHeight, 1);
    const nativeDpr = Math.min(window.devicePixelRatio || 1, 2);
    const inset = this.instruments
      ? parseFloat(getComputedStyle(this.container, '::after').height) || 0
      : 0;
    const road = Math.max(1, h - Math.round(inset));
    this.roadFraction = road / h;
    this.cameraRig.setAspect(w / road);
    this.renderer.setPixelRatio(nativeDpr * this.drs.getScale());
    this.renderer.setSize(w, h, road);
  };
}

function yawOfQuat(q: THREE.Quaternion): number {
  const siny = 2 * (q.w * q.y + q.z * q.x);
  const cosy = 1 - 2 * (q.y * q.y + q.x * q.x);
  return Math.atan2(siny, cosy);
}
