import type { CitySimulation } from '../../src/core';
import {
  FIXED_DT,
  type PassengerTier,
  type TroubleKind,
  type SettlementReport,
} from '../../src/shared';
import { drive, stageApproach } from './route-driver';
import { detectSnapshotAnomalies, makeInput } from './scenarios';

export interface Trip {
  pickupAnchorId: string;
  dropoffAnchorId: string;
  tier: PassengerTier;
}

function isBalanced(report: SettlementReport): boolean {
  const net =
    report.baseFare +
    (report.vehiclePrestigeBonus ?? 0) +
    report.tipBonus +
    report.timeBonus +
    report.thrillBonus +
    report.detourBonus +
    report.nearMissBonus -
    report.repairDeduction;
  return (
    report.totalPayout === Math.max(5, net) && net + report.minimumFareTopUp === report.totalPayout
  );
}

export class ContinuousRun {
  private readonly revision: number;
  private readonly inputs: number[][] = [];
  private readonly calls: Trip[] = [];
  private readonly pending = new Map<number, { x: number; z: number; tick: number }>();
  private failure: { tick: number; reason: string } | null = null;
  private readonly reports: SettlementReport[] = [];
  private impacts = 0;
  private exemptImpacts = 0;
  private troubles = 0;
  private deadlocks = 0;
  private resolved = 0;
  private chunks = 0;
  private tick: number;
  private readonly unsubscribe: () => void;

  constructor(
    private readonly city: CitySimulation,
    firstPickup?: string,
    private readonly getInput: typeof drive = drive,
  ) {
    if (firstPickup) stageApproach(city, firstPickup);
    this.revision = city.sim.getPoseRevision();
    this.tick = city.getVehicleSnapshot().tick;
    this.unsubscribe = city.sim.eventBus.subscribe((event) => {
      switch (event.type) {
        case 'reset':
          this.fail('reset');
          break;
        case 'collision':
          if (event.targetKind !== 'cone' && city.dispatch.getPhase() === 'to_dropoff')
            this.impacts++;
          break;
        case 'collision_exempt':
          if (city.dispatch.getPhase() === 'dropoff_stop') this.exemptImpacts++;
          break;
        case 'settlement':
          this.reports.push(event.report);
          break;
        case 'trouble_spawned':
          this.troubles++;
          break;
        case 'traffic_deadlock_resolved': {
          this.deadlocks++;
          if (this.pending.has(event.npcId)) this.fail('repeated deadlock without movement');
          const npc = city.traffic.getNpcPosition(event.npcId);
          if (!npc) this.resolved++;
          else this.pending.set(event.npcId, { x: npc.worldX, z: npc.worldZ, tick: event.tick });
        }
      }
    });
  }

  get seed(): number {
    return this.city.sim.getSeed();
  }

  private fail(reason: string) {
    this.failure ??= { tick: this.tick, reason };
  }

  private step(wait: boolean) {
    const c = this.city;
    const v = c.getVehicleSnapshot();
    const cx = v.currentChunkCx,
      cz = v.currentChunkCz;
    const u = wait ? makeInput(0, 0, 0, 0, false) : this.getInput(c);
    const last = this.inputs.at(-1);
    if (!last || last[1] !== u.throttle || last[2] !== u.brake || last[3] !== u.steer)
      this.inputs.push([this.tick, u.throttle, u.brake, u.steer]);
    this.tick++;
    c.step(u, FIXED_DT);
    if (c.sim.getPoseRevision() !== this.revision) this.fail('teleport');
    if (v.tick !== this.tick) this.fail('tick discontinuity');
    const anomaly = detectSnapshotAnomalies(v)[0];
    if (anomaly) this.fail(anomaly.kind);
    if (Math.max(Math.abs(v.position.x), Math.abs(v.position.z)) > c.sim.layout.halfExtentM)
      this.fail('left map');
    if (v.activeChunkCount > 9 || v.activeChunkCount < 1) this.fail('chunk coverage');
    if (cx !== v.currentChunkCx || cz !== v.currentChunkCz) this.chunks++;
    for (const [id, origin] of this.pending) {
      const npc = c.traffic.getNpcPosition(id);
      if (!npc || Math.hypot(npc.worldX - origin.x, npc.worldZ - origin.z) >= 1) {
        this.pending.delete(id);
        this.resolved++;
      } else if (this.tick - origin.tick >= 420) this.fail('unresolved deadlock');
    }
  }

  ride(trip?: Trip, budget = 28800, inject?: TroubleKind) {
    const c = this.city;
    const before = c.getProgression();
    const start = this.tick;
    const priorReports = this.reports.length;
    this.impacts = 0;
    this.exemptImpacts = 0;
    const previous = {
      chunks: this.chunks,
      troubles: this.troubles,
      deadlocks: this.deadlocks,
      resolved: this.resolved,
    };
    const offer = c.spawnCall({ ...trip, autoAccept: true });
    const expected = trip ?? offer;
    if (expected) this.calls.push(expected);
    if (
      !offer ||
      !expected ||
      offer.pickupAnchorId !== expected.pickupAnchorId ||
      offer.dropoffAnchorId !== expected.dropoffAnchorId ||
      c.dispatch.getPhase() !== 'to_pickup'
    )
      this.fail('invalid offer');
    let stopped = 0;
    let detour: { edgeId: string; ahead: number; excluded: boolean; reroutes: number } | undefined;
    while (!this.failure && this.reports.length === priorReports) {
      if (this.tick - start >= budget) {
        this.fail('timeout');
        break;
      }
      this.step(false);
      if (inject && !detour && c.dispatch.getPhase() === 'to_dropoff') {
        const original = [...c.navigation.getRouteEdgeIndices()];
        const previousCount = c.navigation.getSnapshot().rerouteCount;
        const trouble = c.triggerTrouble(inject);
        if (!trouble) {
          this.fail('no trouble spawned');
          break;
        }
        detour = {
          edgeId: trouble.edgeId,
          ahead: original.indexOf(trouble.edgeIndex),
          excluded: !c.navigation.getRouteEdgeIndices().includes(trouble.edgeIndex),
          reroutes: c.navigation.getSnapshot().rerouteCount - previousCount,
        };
        if (detour.ahead < 2 || detour.ahead > 3 || !detour.excluded || detour.reroutes !== 1)
          this.fail('no alternate route');
      }
      stopped =
        c.getVehicleSnapshot().speedMs < 0.4 && !c.dispatch.isAutoStopping() ? stopped + 1 : 0;
      if (stopped >= 1200) this.fail('stuck');
    }
    const elapsedTicks = this.tick - start;
    // Observe actual movement after yield overrides before counting a resolution.
    while (!this.failure && this.pending.size) this.step(true);
    const report = this.reports[priorReports];
    const after = c.getProgression();
    // A duplicated charge can still produce a perfectly balanced payout.
    if (
      report &&
      (report.collisionsDuringRide !== this.impacts ||
        report.exemptCollisionsDuringRide !== this.exemptImpacts)
    )
      this.fail('collision count mismatch');
    if (
      !report ||
      !isBalanced(report) ||
      report.arrivedInTime !== report.durationSec <= report.etaSec ||
      (report.smartDetourAwarded && report.durationSec >= report.etaSec) ||
      report.timeBonus > 0 !== (report.tier === 'late' && report.arrivedInTime) ||
      report.callId !== offer?.callId ||
      report.tier !== expected?.tier ||
      this.reports.length !== priorReports + 1 ||
      after.completedCalls !== before.completedCalls + 1 ||
      after.wallet !== before.wallet + report.totalPayout ||
      after.totalEarnings !== before.totalEarnings + report.totalPayout ||
      c.dispatch.getSnapshot().wallet !== after.wallet
    )
      this.fail('settlement mismatch');
    if (
      inject &&
      (!detour ||
        !report?.smartDetourAwarded ||
        report.detourBonus <= 0 ||
        report.durationSec >= report.etaSec)
    )
      this.fail('missing timely detour bonus');
    return {
      ...expected,
      detour,
      callId: offer?.callId,
      elapsedTicks,
      chunks: this.chunks - previous.chunks,
      troubles: this.troubles - previous.troubles,
      deadlocks: this.deadlocks - previous.deadlocks,
      resolved: this.resolved - previous.resolved,
      unresolved: this.deadlocks - this.resolved,
      failure: this.failure,
      report,
      passed: !this.failure && !!report,
    };
  }

  evidence() {
    return {
      calls: this.calls,
      inputs: this.inputs,
      seed: this.city.sim.getSeed(),
      progression: this.city.getProgression(),
      position: this.city.getVehicleSnapshot().position,
    };
  }
  dispose() {
    this.unsubscribe();
    this.city.dispose();
  }
}
