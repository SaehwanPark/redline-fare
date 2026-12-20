import { DrsController } from '../../src/renderer/create-renderer';
import { CitySimulation } from '../../src/core';
import { PerfStatsTracker } from '../../src/renderer/perf-stats';
import { yawFromQuat, type RenderPerfStats, type TimeOfDay } from '../../src/shared';
import { installCameraProbe } from './camera-probe';
import { drive } from '../headless/route-driver';

interface View {
  id: string;
  stage: TimeOfDay;
  pickup: string;
  drop: string;
  approach: number | null;
  frame: number;
  x: number;
  z: number;
}

// Revisit all four reference scenes at the original physics ticks.
export const views: readonly View[] = [
  {
    id: 'broad',
    stage: 'midday',
    pickup: 'anc_cc_city_hall_n',
    drop: 'anc_hw_vine_e',
    approach: null,
    frame: 275,
    x: 0.7075,
    z: 243.1774,
  },
  {
    id: 'merge',
    stage: 'evening_rush',
    pickup: 'anc_hw_market_ramp',
    drop: 'anc_cc_city_hall_s',
    approach: 22,
    frame: 910,
    x: -741.3401,
    z: -415.5777,
  },
  {
    id: 'parkway',
    stage: 'evening_rush',
    pickup: 'anc_pk_logan_s',
    drop: 'anc_pk_art_museum',
    approach: 22,
    frame: 550,
    x: -270.6023,
    z: -307.9734,
  },
  {
    id: 'old-city',
    stage: 'late_night',
    pickup: 'anc_oc_5th_cobble',
    drop: 'anc_cc_city_hall_s',
    approach: 39,
    frame: 203,
    // Comfort limits drive force on cobblestones from 1.15.0. See docs/driving-center.md.
    x: 618.9403,
    z: 34.1772,
  },
];

function observe(view: View) {
  const measure = new URLSearchParams(location.search).has('camera') ? installCameraProbe() : null;
  const spawn = CitySimulation.prototype.spawnCall;
  const step = CitySimulation.prototype.step;
  const record = PerfStatsTracker.prototype.record;
  let city: CitySimulation;
  let revision = 0;
  let status: Readonly<RenderPerfStats>;
  let frame = 0;
  let peakCalls = 0;

  function prepare(simulation: CitySimulation) {
    if (city) throw Error('Expected one call');
    city = simulation;
    simulation.setTimeOfDay(view.stage);
    simulation.setAutoCycleTime(false);
    const anchor = simulation.roadGraph.anchorById.get(view.pickup);
    if (!anchor) throw Error(view.pickup);
    if (view.approach !== null) {
      simulation.sim.teleportToPose(
        anchor.pos.x - anchor.dirX * view.approach,
        anchor.pos.z - anchor.dirZ * view.approach,
        Math.atan2(-anchor.dirX, -anchor.dirZ),
      );
    }
    revision = simulation.sim.getPoseRevision();
  }
  CitySimulation.prototype.spawnCall = function () {
    prepare(this);
    return spawn.call(this, {
      tier: 'standard_vip',
      pickupAnchorId: view.pickup,
      dropoffAnchorId: view.drop,
      autoAccept: true,
    });
  };
  CitySimulation.prototype.step = function (_input, dt) {
    return step.call(this, drive(this), dt);
  };
  PerfStatsTracker.prototype.record = function (...args) {
    frame++;
    status = record.apply(this, args);
    peakCalls = Math.max(peakCalls, status.drawCalls);
    return status;
  };
  return () => {
    if (city.sim.getPoseRevision() !== revision) throw Error('Unexpected pose change');
    const v = city.getVehicleSnapshot();
    return {
      projection: measure?.(city),
      frame,
      tick: v.tick,
      x: v.position.x,
      z: v.position.z,
      yaw: yawFromQuat(v.rotation),
      speedKmh: v.speedKmh,
      stage: city.traffic.getTimeOfDay(),
      phase: city.dispatch.getPhase(),
      impacts: v.totalCollisions,
      backend: status.backendName,
      scale: status.drsScale,
      calls: status.drawCalls,
      peakCalls,
      triangles: status.triangles,
    };
  };
}

declare global {
  interface Window {
    readStreetView: ReturnType<typeof observe>;
  }
}

if (typeof window !== 'undefined') {
  if (new URLSearchParams(location.search).has('floor')) {
    const update = DrsController.prototype.update;
    DrsController.prototype.update = function (ms, dt, renderer, dpr) {
      return update.call(this, Math.max(ms, 30), dt, renderer, dpr);
    };
  }
  const id = new URLSearchParams(location.search).get('view');
  const view = views.find((item) => item.id === id);
  if (!view) throw Error('Unknown reference view');
  window.readStreetView = observe(view);
}
