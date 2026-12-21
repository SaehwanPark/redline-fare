import { describe, expect, it } from 'vitest';
import { HeadlessSimulation } from '../src/core';
import { WHITEBOX_TEST_TRACK } from '../src/data/whitebox-track';
import { FIXED_DT, MAX_PHYSICS_SPEED_MS, type NpcProxyTransform } from '../src/shared';
import { McpHeadlessSession } from '../dev/mcp/tools';
import { detectSnapshotAnomalies, makeInput } from '../dev/headless/scenarios';

describe('headless simulation & MCP session contracts', () => {
  it('settles Phase 0 test box and keeps vehicle upright on 4 wheels without DOM', async () => {
    const sim = await HeadlessSimulation.create({
      layout: WHITEBOX_TEST_TRACK,
      seed: 99,
      presetId: 'ff_compact',
      drivingMode: 'Comfort',
    });
    for (let i = 0; i < 360; i += 1) {
      sim.step(makeInput(0, 0, 0), FIXED_DT);
    }
    const snap = sim.getSnapshot();
    expect(snap.testBoxPosition.y).toBeGreaterThan(0.35);
    expect(snap.testBoxPosition.y).toBeLessThan(0.7);
    expect(snap.groundedWheels).toBe(4);
    expect(snap.uprightDot).toBeGreaterThan(0.99);
    sim.dispose();
  });

  it('waits for both bumpers to clear on activation, then reports a real re-contact', async () => {
    const layout = WHITEBOX_TEST_TRACK;
    const sim = await HeadlessSimulation.create({ layout, presetId: 'ff_exec' });
    try {
      const car: NpcProxyTransform = {
        id: 0,
        active: true,
        mode: 'kinematic',
        x: layout.spawnPos.x,
        y: 0.74,
        z: layout.spawnPos.z - 2.9,
        yawRad: 0,
        halfWidthM: 0.925,
        halfHeightM: 0.74,
        halfLengthM: 2.15,
      };
      const v = sim.getSnapshot();
      const proxies = [car];
      const idle = makeInput();
      const launch = makeInput(0.85, 0, 0, 0, false);
      for (let i = 0; i < 80; i++) {
        sim.syncNpcProxies(proxies);
        sim.step(launch);
        car.z -= 0.064;
      }
      expect(v.totalCollisions).toBe(0);
      expect(v.speedMs).toBeGreaterThan(1);
      for (let i = 0; i < 80 && v.totalCollisions === 0; i++) {
        car.z += 0.064;
        sim.syncNpcProxies(proxies);
        sim.step(idle);
      }
      expect(v.totalCollisions).toBe(1);
    } finally {
      sim.dispose();
    }
  });

  it('counts simultaneous street objects separately and rearms only after leaving them', async () => {
    const track = WHITEBOX_TEST_TRACK;
    const walls = [-0.6, 0.6].map((x, i) => ({
      id: 'tree_' + i,
      fixture: 'tree' as const,
      centerX: x,
      centerZ: track.spawnPos.z - 8,
      halfWidthX: 0.246,
      halfLengthZ: 0.246,
      heightM: 2,
      yawRad: 0,
    }));
    const sim = await HeadlessSimulation.create({
      layout: { ...track, walls, cones: [] },
      presetId: 'ff_compact',
      seed: 42,
    });
    const gas = makeInput(1);
    const hits: string[] = [];
    const off = sim.eventBus.subscribe((e) => {
      if (e.type === 'collision') hits.push(e.targetId ?? e.targetKind);
    });
    try {
      for (let attempt = 1; attempt <= 2; attempt++) {
        sim.teleportToPose(track.spawnPos.x, track.spawnPos.z, 0);
        for (let tick = 0; tick < 420; tick++) sim.step(gas);
        expect(hits.sort()).toEqual(['tree_0', 'tree_1']);
        expect(sim.getSnapshot().totalCollisions).toBe(2 * attempt);
        hits.length = 0;
      }
    } finally {
      off();
      sim.dispose();
    }
  });

  it('releases both NPC colliders on consecutive impacts without launching the chassis', async () => {
    const layout = WHITEBOX_TEST_TRACK;
    const sim = await HeadlessSimulation.create({ layout, seed: 42, presetId: 'ff_compact' });
    try {
      const cars: NpcProxyTransform[] = [-1, 1].map((sign, id) => ({
        id,
        active: true,
        mode: 'kinematic',
        x: layout.spawnPos.x,
        y: 0.75,
        z: layout.spawnPos.z + sign * 8,
        yawRad: sign < 0 ? Math.PI : 0,
        halfWidthM: 0.94,
        halfHeightM: 0.75,
        halfLengthM: 2.15,
      }));
      const collisions: number[] = [];
      sim.setNpcCollisionHandler((id) => {
        collisions.push(id);
        cars[id]!.mode = 'dynamic';
      });
      let peakHeight = 0;
      for (let tick = 0; tick < 480; tick++) {
        for (const car of cars) if (car.mode === 'kinematic') car.z += car.id === 0 ? 0.08 : -0.08;
        sim.syncNpcProxies(cars);
        sim.step(makeInput());
        peakHeight = Math.max(peakHeight, sim.getSnapshot().position.y);
      }
      expect(collisions.sort()).toEqual([0, 1]);
      expect(sim.getSnapshot().totalCollisions).toBe(2);
      expect(peakHeight).toBeLessThan(1.5);
      expect(sim.getSnapshot().groundedWheels).toBe(4);
    } finally {
      sim.dispose();
    }
  });

  it('keeps the same impact when an NPC crosses the yaw seam at contact', async () => {
    async function impact(turnAt?: number, wrapped = false) {
      const layout = WHITEBOX_TEST_TRACK;
      const sim = await HeadlessSimulation.create({ layout, seed: 42, presetId: 'ff_compact' });
      const car: NpcProxyTransform = {
        id: 0,
        active: true,
        mode: 'kinematic',
        x: layout.spawnPos.x - 1.1,
        y: 0.75,
        z: layout.spawnPos.z - 8,
        yawRad: Math.PI,
        halfWidthM: 0.94,
        halfHeightM: 0.75,
        halfLengthM: 2.15,
      };
      try {
        for (let tick = 0; tick < 70; tick++) {
          car.z += 0.08;
          // At first contact the NPC finishes a turn and adopts its exit lane's yaw.
          if (tick === turnAt) car.yawRad = (wrapped ? -Math.PI : Math.PI) + 0.00003;
          sim.syncNpcProxies([car]);
          sim.step(makeInput());
          const { lastImpulseNs, speedMs } = sim.getSnapshot();
          if (lastImpulseNs > 0) return { tick, lastImpulseNs, speedMs };
        }
        throw new Error('Missing NPC collision');
      } finally {
        sim.dispose();
      }
    }
    const { tick } = await impact();
    const reference = await impact(tick);
    const wrapped = await impact(tick, true);
    expect(wrapped.tick).toBe(reference.tick);
    expect(wrapped.lastImpulseNs).toBeCloseTo(reference.lastImpulseNs, 1);
    expect(wrapped.speedMs).toBeCloseTo(reference.speedMs, 4);
  });

  it('detects a collision launch even after the safety clamp rounds the speed down', async () => {
    const sim = await HeadlessSimulation.create({ layout: WHITEBOX_TEST_TRACK, seed: 42 });
    try {
      const speedMs = MAX_PHYSICS_SPEED_MS - 0.000003;
      const atLimit = { ...sim.getSnapshot(), speedMs, speedKmh: speedMs * 3.6 };
      expect(detectSnapshotAnomalies(atLimit)).toEqual([]);
      expect(detectSnapshotAnomalies({ ...atLimit, lastImpulseNs: 659926 })).toMatchObject([
        { kind: 'speed_runaway' },
      ]);
    } finally {
      sim.dispose();
    }
  });

  it('avoids a full spin when a curb stop uses an equivalent negative yaw', async () => {
    const layout = WHITEBOX_TEST_TRACK;
    const sim = await HeadlessSimulation.create({ layout, seed: 42, presetId: 'ff_compact' });
    try {
      const { x, z } = layout.spawnPos;
      sim.teleportToPose(x, z, Math.PI);
      sim.beginKinematicPose(x, sim.getSnapshot().position.y, z, -Math.PI + 0.00003);
      sim.step(makeInput());
      expect(sim.getSnapshot().angularVelocity.y).toBeCloseTo(0.00003 / FIXED_DT, 4);
    } finally {
      sim.dispose();
    }
  });

  it('releases the curb stop without feeding its last movement into tire forces', async () => {
    const layout = WHITEBOX_TEST_TRACK;
    const sim = await HeadlessSimulation.create({ layout, seed: 42, presetId: 'ff_compact' });
    try {
      const { x, z } = layout.spawnPos;
      sim.teleportToPose(x, z, 0);
      sim.beginKinematicPose(x + 0.1, sim.getSnapshot().position.y, z - 0.04, 0.02);
      sim.step(makeInput());
      expect(sim.getSnapshot().speedMs).toBeGreaterThan(1);
      sim.endKinematicPose();
      sim.step(makeInput());
      const released = sim.getSnapshot();
      expect(released.groundedWheels).toBe(4);
      expect(released.maxGripUtilization).toBeLessThan(0.01);
      expect(released.speedMs).toBeLessThan(0.01);
    } finally {
      sim.dispose();
    }
  });

  it('reproduces identical state deterministically from captured replay', async () => {
    const sim = await HeadlessSimulation.create({
      layout: WHITEBOX_TEST_TRACK,
      seed: 4242,
      presetId: 'awd_hatch',
      drivingMode: 'Sport',
    });
    for (let i = 0; i < 240; i += 1) {
      const steer = i > 100 && i < 190 ? 0.5 : 0;
      const input = makeInput(0.85, 0, steer, 0, true);
      if (i >= 110 && i < 140) input.assists = { response: 50, countersteer: 0, stability: 10 };
      if (i >= 108 && i < 124) input.keyboardResponse = 60;
      sim.step(input, FIXED_DT);
    }
    const refPos = { ...sim.getSnapshot().position };
    const replay = sim.captureReplay();
    expect(replay.samples.find((s) => s.tick === 110)?.assists).toEqual({
      response: 50,
      countersteer: 0,
      stability: 10,
    });
    expect(replay.samples.find((s) => s.tick === 140)).not.toHaveProperty('assists');
    expect(replay.samples.find((s) => s.tick === 108)?.keyboardResponse).toBe(60);
    expect(replay.samples.find((s) => s.tick === 124)).not.toHaveProperty('keyboardResponse');

    sim.reset(replay.seed, replay.presetId, replay.drivingMode);
    let idx = 0;
    let active = makeInput(0, 0, 0);
    for (let t = 0; t < replay.totalTicks; t += 1) {
      const s = replay.samples[idx];
      if (s && s.tick === t) {
        active = makeInput(s.throttle, s.brake, s.steer, s.handbrake, s.isDigitalSteer);
        active.keyboardResponse = s.keyboardResponse ?? 100;
        if (s.assists) active.assists = s.assists;
        idx += 1;
      }
      sim.step(active, replay.dtSec);
    }
    const repPos = sim.getSnapshot().position;
    expect(repPos.x).toBeCloseTo(refPos.x, 4);
    expect(repPos.y).toBeCloseTo(refPos.y, 4);
    expect(repPos.z).toBeCloseTo(refPos.z, 4);
    sim.dispose();
  });

  it('exposes validated MCP session tools for both whitebox and mini_city scenes', async () => {
    const session = new McpHeadlessSession();
    const resetRes = await session.reset({
      scene: 'whitebox',
      seed: 7,
      presetId: 'fr_coupe',
      drivingMode: 'Comfort',
    });
    expect(resetRes.tick).toBe(0);

    const stepRes = await session.step({ ticks: 180, throttle: 1 });
    expect(stepRes.tick).toBe(180);
    expect(stepRes.speedKmh).toBeGreaterThan(20);
    expect(stepRes.anomalies).toHaveLength(0);

    const badPreset = await session.loadPreset({ presetJson: { bad: true } });
    expect(badPreset.ok).toBe(false);

    const goodPreset = await session.loadPreset({ presetId: 'rr_classic', drivingMode: 'Drift' });
    expect(goodPreset.ok).toBe(true);

    const snap = await session.getSnapshot();
    const presetId = 'vehicle' in snap ? snap.vehicle.presetId : snap.presetId;
    expect(presetId).toBe('rr_classic');

    const events = await session.getEvents(0);
    expect(Array.isArray(events)).toBe(true);

    const replay = await session.captureReplay();
    expect(replay.schemaVersion).toBe(1);
    expect(replay.samples.length).toBeGreaterThan(0);

    // Phase 2 MCP extensions on mini_city
    const scenarios = session.listScenarios();
    expect(scenarios.some((s) => s.phase === 2)).toBe(true);

    const cityReset = await session.reset({
      scene: 'mini_city',
      seed: 77,
      presetId: 'fr_coupe',
      drivingMode: 'Sport',
      timeOfDay: 'midday',
    });
    expect(cityReset.scene).toBe('mini_city');
    expect(cityReset.traffic?.activeNpcCount).toBeGreaterThan(5);

    const invalid = await session.spawnCall({
      pickupAnchorId: 'unknown-stop',
      dropoffAnchorId: 'anc_city_hall_n',
      autoAccept: true,
    });
    expect(invalid.ok).toBe(false);

    const callRes = await session.spawnCall({
      tier: 'thrill',
      pickupAnchorId: 'anc_broad_south',
      dropoffAnchorId: 'anc_city_hall_n',
      autoAccept: true,
    });
    expect(callRes.ok).toBe(true);

    const troubleRes = await session.triggerTrouble({ kind: 'construction' });
    expect(troubleRes.ok).toBe(true);

    const cityStep = await session.step({ ticks: 60, throttle: 0.5 });
    expect(cityStep.nav?.hasRoute).toBe(true);
    expect(cityStep.dispatch?.activeTier).toBe('thrill');
    expect(cityStep.traffic?.activeTroubles).toBeGreaterThanOrEqual(1);

    session.dispose();
  });
});
