import { PHILLY_GRAPH as graph, PHILLY_CITY_PACK, PHILLY_WORLD_LAYOUT } from '../data/philly-city';
import { CENTER_SEED } from '../data/skills-course';
import { computeAnchorRoute } from '../navigation';
import type { CurbAnchor } from '../shared/road-graph';
import { yawFromQuat } from '../shared/math';
import type { RawInputFrame } from '../shared/types';
import { CitySimulation } from './city-simulation';

const pickup = graph.anchorById.get('anc_cc_broad_mid_s')!;
const dropoff = graph.anchorById.get('anc_cc_market_w')!;
const route = computeAnchorRoute(graph, pickup.id, dropoff.id)!;
export const roadDistance = route.totalDistanceM;
// One mandatory cross-section per intermediate edge, in travel order.
export const checkpoints = route.edgeIndices.slice(1, -1).map((index): CurbAnchor => {
  const e = graph.edges[index]!;
  return {
    ...pickup,
    id: 'exam-' + e.id,
    name: e.streetName,
    edgeId: e.id,
    edgeIndex: index,
    pos: {
      x: (e.startX + e.endX) / 2 + e.rightX * 2,
      y: 0,
      z: (e.startZ + e.endZ) / 2 + e.rightZ * 2,
    },
    yawRad: e.yawRad,
    dirX: e.dirX,
    dirZ: e.dirZ,
    rightX: e.rightX,
    rightZ: e.rightZ,
  };
});
export type RoadFault = 'collision' | 'speed' | 'route' | 'score' | 'stop';
export class RoadExam {
  accepted = false;
  onboard = false;
  passed = false;
  fault: RoadFault | null = null;
  score = 100;
  count = 0;
  returning = false;
  tooClose = false;
  speeding = false;
  private fastTicks = 0;
  private closeTicks = 0;
  private jerkTicks = 0;
  private collisions = 0;
  private checkpointScore = 100;
  private constructor(readonly city: CitySimulation) {
    this.offer();
  }
  static async create() {
    return new RoadExam(
      await CitySimulation.create({
        layout: { ...PHILLY_WORLD_LAYOUT, spawnPos: { x: 4, y: 0.85, z: 403 }, spawnYawRad: 0 },
        roadGraph: graph,
        cityPack: PHILLY_CITY_PACK,
        seed: CENTER_SEED,
        presetId: 'ff_compact',
        drivingMode: 'Comfort',
        autoCycleTime: false,
        autoTroubles: false,
        timeOfDay: 'midday',
        examination: true,
      }),
    );
  }
  private offer() {
    const call = this.city.spawnCall({
      pickupAnchorId: pickup.id,
      dropoffAnchorId: dropoff.id,
      tier: 'standard_vip',
    });
    if (!call) throw Error('Missing examiner route');
  }
  get limit() {
    const edge = graph.edges[this.city.navigation.getCurrentEdgeIndex()];
    return Math.min(50, Math.round((edge?.speedLimitMs ?? 13.89) * 3.6));
  }
  accept() {
    if (!this.accepted) this.accepted = this.city.acceptOffer();
  }
  restart() {
    const city = this.city;
    const full = this.passed || this.fault === 'score';
    city.sim.endKinematicPose();
    city.reset(CENTER_SEED, 'ff_compact', 'Comfort', 'midday');
    if (full) {
      this.onboard = false;
      this.count = 0;
      this.checkpointScore = 100;
    }
    this.accepted = this.passed = this.returning = this.speeding = this.tooClose = false;
    this.fastTicks = this.closeTicks = this.jerkTicks = this.collisions = 0;
    this.score = this.checkpointScore;
    this.fault = null;
    if (this.onboard) {
      const a = checkpoints[this.count - 1] ?? pickup;
      city.sim.teleportToPose(a.pos.x, a.pos.z, a.yawRad);
      city.traffic.reset(city.sim.rng, 'midday', a.pos.x, a.pos.z);
    }
    this.offer();
    this.accept();
    if (this.onboard) city.resumeExamRide();
  }
  step(input: Readonly<RawInputFrame>) {
    if (!this.accepted || this.fault || this.passed) return;
    const { city } = this;
    const before = city.dispatch.getPhase();
    city.step(input);
    const phase = city.dispatch.getPhase();
    const v = city.getVehicleSnapshot();
    if (v.totalCollisions > this.collisions) {
      this.collisions = v.totalCollisions;
      if (!v.autoStopActive) {
        if (v.lastImpulseNs > 2500) {
          this.fault = 'collision';
          return;
        }
        this.score -= 8;
      }
    }
    if (phase === 'settled') {
      if (!this.onboard || this.count !== checkpoints.length) this.fault = 'route';
      else if (this.score < 60) this.fault = 'score';
      else this.passed = true;
      return;
    }
    if (city.dispatch.isAutoStopping()) {
      if (before !== phase && city.dispatch.getSnapshot().curbStop.style !== 'Smooth')
        this.score -= 4;
      return;
    }
    if (phase === 'to_dropoff' && !this.onboard) {
      this.onboard = true;
      this.checkpointScore = this.score;
    }
    this.assess();
    this.checkRoute();
  }
  private assess() {
    const v = this.city.getVehicleSnapshot();
    this.speeding = v.speedKmh > this.limit + 2;
    this.fastTicks = this.speeding ? this.fastTicks + 1 : 0;
    if (this.fastTicks === 120) this.score -= 6;
    if (this.fastTicks > 180 && v.speedKmh > this.limit + 20) this.fault = 'speed';
    const harsh = Math.abs(v.weightTransfer.latG) > 0.68 || v.weightTransfer.longG < -0.7;
    this.jerkTicks = harsh ? this.jerkTicks + 1 : 0;
    if (this.jerkTicks === 36) this.score -= 3;
    this.tooClose = false;
    if (v.forwardSpeedMs > 3) {
      const yaw = yawFromQuat(v.rotation),
        fx = -Math.sin(yaw),
        fz = -Math.cos(yaw);
      const traffic = this.city.traffic;
      for (let i = 0; i < traffic.npcCapacity; i++) {
        const car = traffic.readNpcMotion(i);
        if (!car || Math.cos(car.yawRad - yaw) < 0.85) continue;
        const dx = car.worldX - v.position.x,
          dz = car.worldZ - v.position.z;
        const along = dx * fx + dz * fz;
        if (
          along > 0 &&
          along < 2 + car.lengthM / 2 + v.speedMs * 1.2 &&
          Math.abs(dx * fz - dz * fx) < 1.9
        ) {
          this.tooClose = true;
          break;
        }
      }
    }
    this.closeTicks = this.tooClose ? this.closeTicks + 1 : 0;
    if (this.closeTicks === 90) this.score -= 5;
  }
  private checkRoute() {
    const city = this.city;
    const v = city.getVehicleSnapshot();
    const { x, z } = v.position;
    const point = this.onboard ? checkpoints[this.count] : undefined;
    const goal = point ?? (this.onboard ? dropoff : pickup);
    const dx = x - goal.pos.x,
      dz = z - goal.pos.z;
    const along = dx * goal.dirX + dz * goal.dirZ;
    const side = Math.abs(dx * goal.rightX + dz * goal.rightZ);
    const yaw = yawFromQuat(v.rotation);
    if (point && Math.abs(along) < 9 && side < 9 && Math.cos(yaw - point.yawRad) > 0.5) {
      this.count++;
      this.checkpointScore = this.score;
      if (this.returning) {
        this.guide(dropoff);
        this.returning = false;
      }
      return;
    }
    if (!point && along > 10 && side < 10) {
      this.fault = 'stop';
      return;
    }
    if (point) {
      const edge = graph.edges[point.edgeIndex]!;
      const prev = graph.edges[route.edgeIndices[this.count]!]!;
      const beyond = (x - prev.endX) * prev.dirX + (z - prev.endZ) * prev.dirZ;
      const cross = Math.abs((x - prev.startX) * prev.rightX + (z - prev.startZ) * prev.rightZ);
      if (
        !this.returning &&
        ((along > 12 && side < 20) ||
          (side > 19 && (cross > 19 || beyond > prev.setbackM + 19)) ||
          along < -edge.lengthM - 115)
      ) {
        this.returning = true;
        this.guide(point);
      }
      if (Math.hypot(dx, dz) > 260) this.fault = 'route';
    }
  }
  private guide(anchor: CurbAnchor) {
    const city = this.city,
      v = city.getVehicleSnapshot(),
      yaw = yawFromQuat(v.rotation);
    city.navigation.setTargetAnchor(
      anchor,
      v.position.x,
      v.position.z,
      -Math.sin(yaw),
      -Math.cos(yaw),
      city.traffic.edgeWeights,
      v.tick,
      v.simTimeSec,
    );
  }
}
