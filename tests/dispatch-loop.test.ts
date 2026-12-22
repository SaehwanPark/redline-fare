import { describe, expect, it } from 'vitest';
import { MINI_CITY_GRAPH } from '../src/data/mini-city';
import { DispatchController, type DispatchStepInput } from '../src/dispatch';
import { FIXED_DT, SeededRng, SimEventBus, type DrivingMode } from '../src/shared';

const pickup = MINI_CITY_GRAPH.anchorById.get('anc_market_w')!;
const dropoff = MINI_CITY_GRAPH.anchorById.get('anc_3rd_oldcity')!;
const trip = { pickupAnchorId: pickup.id, dropoffAnchorId: dropoff.id } as const;
const callbacks = { onTargetAnchorChanged() {} };

function setup() {
  let mode: DrivingMode = 'Drift';
  const dispatch = new DispatchController(MINI_CITY_GRAPH, new SimEventBus(), () => mode);
  const rng = new SeededRng(20261219);
  const routeEstimator = () => 400;
  let tick = 0;
  function step(overrides: Partial<DispatchStepInput> = {}, ticks = 1) {
    for (let i = 0; i < ticks; i++) {
      tick++;
      dispatch.step(
        {
          dt: FIXED_DT,
          tick,
          simTimeSec: tick * FIXED_DT,
          rng,
          carX: pickup.pos.x,
          carY: 1,
          carZ: pickup.pos.z,
          velocity: { x: 0, y: 0, z: 0 },
          carYawRad: pickup.yawRad,
          carFwdX: pickup.dirX,
          carFwdZ: pickup.dirZ,
          speedMs: 0,
          speedKmh: 0,
          slipAngleDeg: 0,
          longG: 0,
          latG: 0,
          maxGripUtilization: 0,
          throttle: 0,
          brake: 0,
          handbrake: 0,
          drivingMode: mode,
          currentEdgeIndex: MINI_CITY_GRAPH.spawnEdgeIndex,
          routeEstimator,
          ...overrides,
        },
        callbacks,
      );
    }
  }
  const spawn = (
    options: Parameters<DispatchController['spawnCall']>[1],
    estimate: () => number | null = routeEstimator,
  ) => dispatch.spawnCall(rng, options, tick, tick * FIXED_DT, estimate, callbacks);
  function board() {
    expect(spawn({ ...trip, tier: 'thrill', autoAccept: true })).not.toBeNull();
    step({}, 250);
    expect(dispatch.getPhase()).toBe('to_dropoff');
  }
  return {
    dispatch,
    spawn,
    board,
    step,
    changeMode(next: DrivingMode) {
      mode = next;
    },
    collide: () => dispatch.notifyCollision(10000, tick, tick * FIXED_DT),
  };
}

describe('passenger call constraints and scoring during a trip', () => {
  it('rejects invalid or unreachable named routes without replacing an existing offer', () => {
    const { dispatch, spawn } = setup();
    const first = spawn(trip);
    expect(first).not.toBeNull();
    expect(spawn({ ...trip, pickupAnchorId: 'absent' })).toBeNull();
    expect(spawn({ ...trip, dropoffAnchorId: 'absent' })).toBeNull();
    expect(spawn({ ...trip, dropoffAnchorId: pickup.id })).toBeNull();
    for (const invalid of [null, Number.NaN, Infinity, 0, -1]) {
      expect(spawn(trip, () => invalid)).toBeNull();
      expect(spawn({}, () => invalid)).toBeNull();
    }
    expect(dispatch.getSnapshot().offer).toEqual(first);
    expect(spawn(trip, () => 98)?.routeDistanceM).toBe(98);
  });

  it.each([false, true])('keeps both curb waits out of fare time (hold throttle %s)', (hold) => {
    const { dispatch, spawn, step } = setup();
    expect(spawn({ ...trip, tier: 'standard_vip', autoAccept: true })).not.toBeNull();
    const enter = (a: typeof pickup) =>
      step({
        carX: a.pos.x - a.dirX * 4,
        carZ: a.pos.z - a.dirZ * 4,
        carYawRad: a.yawRad,
        carFwdX: a.dirX,
        carFwdZ: a.dirZ,
        velocity: { x: a.dirX * 3, y: 0, z: a.dirZ * 3 },
        speedKmh: 10.8,
        speedMs: 3,
      });
    function wait() {
      const { curbStop } = dispatch.getSnapshot();
      expect(curbStop.alignDurationSec + curbStop.waitDurationSec).toBe(2);
      const ticks = hold ? Math.ceil(curbStop.alignDurationSec / FIXED_DT) : 240;
      step({ throttle: hold ? 1 : 0 }, ticks - 1);
      expect(dispatch.isAutoStopping()).toBe(true);
      step({ throttle: hold ? 1 : 0 });
      expect(dispatch.isAutoStopping()).toBe(false);
    }
    enter(pickup);
    expect(dispatch.getSnapshot().curbStop.alignDurationSec).toBeGreaterThan(1);
    wait();
    expect(dispatch.getSnapshot().rideElapsedSec).toBe(0);
    step({}, 119);
    enter(dropoff);
    expect(dispatch.getSnapshot().rideElapsedSec).toBeCloseTo(1, 10);
    wait();
    expect(dispatch.getSnapshot().lastSettlement?.durationSec).toBeCloseTo(1, 10);
  });

  it('preserves a fixed drop-off when the first random pickup is the same anchor', () => {
    const { spawn } = setup();
    const anchors = MINI_CITY_GRAPH.curbAnchors;
    const rng = new SeededRng(20261219);
    const id = anchors[Math.floor(rng.next() * anchors.length)]!.id;
    const offer = spawn({ tier: 'late', dropoffAnchorId: id });
    expect(offer?.dropoffAnchorId).toBe(id);
    expect(offer?.pickupAnchorId).not.toBe(id);
  });

  it.each([
    [-0.2, 'Smooth'],
    [-0.8, 'Skid'],
  ] as const)(
    'does not reward a rolling U-turn as a drift or ignore braking at %s G',
    (longG, expected) => {
      const { board, dispatch, step } = setup();
      board();
      step(
        { speedMs: 12, speedKmh: 43.2, slipAngleDeg: 14, handbrake: 1, maxGripUtilization: 1 },
        120,
      );
      expect(dispatch.getSnapshot()).toMatchObject({ riskCombo: 0, driftSeconds: 0 });
      step({
        carX: dropoff.pos.x,
        carZ: dropoff.pos.z,
        carFwdX: dropoff.dirX,
        carFwdZ: dropoff.dirZ,
        longG,
        maxGripUtilization: 1,
      });
      expect(dispatch.getSnapshot().curbStop.style).toBe(expected);
    },
  );

  it('reports the current mode even between steps and restarts the combo after an impact', () => {
    const { board, dispatch, step, collide, changeMode } = setup();
    board();
    const drift = { speedMs: 25, speedKmh: 90, slipAngleDeg: 12 };
    step(drift, 240);
    expect(dispatch.getSnapshot()).toMatchObject({ riskCombo: 4, riskMultiplier: 2.55 });
    changeMode('Sport');
    expect(dispatch.getSnapshot().riskMultiplier).toBe(2.1);
    changeMode('Comfort');
    expect(dispatch.getSnapshot().riskMultiplier).toBe(1.8);
    changeMode('Drift');
    for (let n = 0; n < 3; n++) expect(collide()).toBe(false);
    expect(dispatch.getSnapshot()).toMatchObject({
      riskCombo: 0,
      riskMultiplier: 1.75,
      satisfaction: 5,
    });
    step({ ...drift, longG: 1.5 });
    expect(dispatch.getSnapshot()).toMatchObject({
      riskCombo: 1,
      riskMultiplier: 1.95,
      driftSeconds: 2.01,
      satisfaction: 5,
    });
    const target = {
      carX: dropoff.pos.x,
      carZ: dropoff.pos.z,
      carFwdX: dropoff.dirX,
      carFwdZ: dropoff.dirZ,
    };
    step(target);
    expect(collide()).toBe(true);
    expect(dispatch.getSnapshot().riskCombo).toBe(1);
    step(target, 250);
    const report = dispatch.getSnapshot().lastSettlement;
    expect(report).toMatchObject({
      peakCombo: 4,
      driftSeconds: 2.01,
      collisionsDuringRide: 3,
      exemptCollisionsDuringRide: 1,
      repairDeduction: 84,
    });
    expect(report?.thrillBonus).toBe(
      Math.round(
        (241 * FIXED_DT * 11 +
          (drift.speedMs - 16) * 1.2 +
          (report?.dropoffStyle === 'Stylish' ? 26 : 0)) *
          1.95,
      ),
    );
  });

  it('does not erase a longer near-miss streak on the first tick of a drift', () => {
    const { board, dispatch, step } = setup();
    board();
    for (let i = 0; i < 14; i++) dispatch.notifyNearMiss();
    step({ speedMs: 25, speedKmh: 90, slipAngleDeg: 12 });
    expect(dispatch.getSnapshot().riskCombo).toBe(14);
  });

  it.each([120, 255])('distinguishes arrival one tick before, at and after a %is ETA', (eta) => {
    for (const offset of [0, -1, 1]) {
      const { dispatch, spawn, step } = setup();
      const offer = spawn({ ...trip, tier: 'late', autoAccept: true }, () => (eta - 12) * 11.2);
      expect(offer?.estimatedEtaSec).toBe(eta);
      for (let i = 0; i < 250 && dispatch.getPhase() !== 'to_dropoff'; i++) step();
      expect(dispatch.getPhase()).toBe('to_dropoff');
      dispatch.notifyTroubleOnRoute(
        (MINI_CITY_GRAPH.spawnEdgeIndex + 1) % MINI_CITY_GRAPH.edges.length,
      );
      const ticks = eta / FIXED_DT + offset;
      step({}, ticks - 1);
      const target = {
        carX: dropoff.pos.x,
        carZ: dropoff.pos.z,
        carFwdX: dropoff.dirX,
        carFwdZ: dropoff.dirZ,
      };
      step(target);
      expect(dispatch.getPhase()).toBe('dropoff_stop');
      const remaining = dispatch.getSnapshot().etaRemainingSec;
      step(target, 250);
      const report = dispatch.getSnapshot().lastSettlement;
      expect(report?.arrivedInTime).toBe(offset <= 0);
      expect(report?.timeBonus).toBe(offset <= 0 ? 12 : 0);
      expect(report?.detourBonus).toBe(offset < 0 ? 18 : 0);
      expect(report?.durationSec).toBeCloseTo(ticks * FIXED_DT, 6);
      expect(remaining).toBeCloseTo(Math.max(0, -offset * FIXED_DT), 6);
    }
  });

  it('counts each completed 75-tick drift interval, including a new streak after impact', () => {
    const { board, dispatch, step, collide } = setup();
    board();
    const drift = { speedMs: 25, speedKmh: 90, slipAngleDeg: 12 };
    for (let streak = 0; streak < 2; streak++) {
      for (let i = 1; i <= 11; i++) {
        step(drift, 74);
        expect(dispatch.getSnapshot().riskCombo).toBe(i);
        step(drift);
        expect(dispatch.getSnapshot().riskCombo).toBe(i + 1);
      }
      expect(collide()).toBe(false);
    }
    expect(dispatch.getSnapshot().driftSeconds).toBe(13.75);
  });
});

it('keeps the only reachable offer even when both legs have been driven recently', () => {
  const { dispatch } = setup();
  let estimates = 0;
  const offer = dispatch.spawnCall(
    new SeededRng(10),
    { tier: 'late' },
    0,
    0,
    () => {
      estimates++;
      return estimates === 1 ? { distance: 250, weight: Math.exp(-8) } : null;
    },
    callbacks,
  );
  expect(estimates).toBeGreaterThan(1);
  expect(offer?.routeDistanceM).toBe(250);
  expect(offer?.offerExpiresInSec).toBe(25);
});

it('finds a valid destination after every random draw missed, preserving a fixed pickup', () => {
  const { dispatch } = setup();
  const rng = new SeededRng(9);
  rng.next = () => 0;
  const start = MINI_CITY_GRAPH.curbAnchors[0]!.id;
  const end = MINI_CITY_GRAPH.curbAnchors.at(-1)!.id;
  const offer = dispatch.spawnCall(
    rng,
    { tier: 'late', pickupAnchorId: start },
    0,
    0,
    (a, b) => (a === start && b === end ? { distance: 401, weight: 1 } : null),
    callbacks,
  );
  expect(offer).toMatchObject({ pickupAnchorId: start, dropoffAnchorId: end, routeDistanceM: 401 });
});
