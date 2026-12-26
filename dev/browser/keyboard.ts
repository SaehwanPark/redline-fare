import { issued } from './licensed';
import type { ProgressionState } from '../../src/shared/progression';
import { keyThrottle } from '../../src/input/key-throttle';
import assert from 'node:assert/strict';
import { CitySimulation } from '../../src/core';
import { PHILLY_GRAPH, PHILLY_CITY_PACK, PHILLY_WORLD_LAYOUT } from '../../src/data/philly-city';
import { MINI_CITY_GRAPH, MINI_CITY_WORLD_LAYOUT } from '../../src/data/mini-city';
import { drive } from '../headless/route-driver';
import { makeInput, detectSnapshotAnomalies } from '../headless/scenarios';

const seed = 20261219;
export const frameMs = 50;
const ticksPerFrame = 6;
export const saveKey = 'drive-lets-drive:progression:v1';

// Record only keys from the actual spawn and default offer, including the trip
// between each drop-off and the next pickup. No test poses or preset calls.
export async function record(
  philly: boolean,
  minimumSeconds = 0,
  initial: ProgressionState = issued,
  tripsWanted = 3,
) {
  const city = await CitySimulation.create({
    layout: philly ? PHILLY_WORLD_LAYOUT : MINI_CITY_WORLD_LAYOUT,
    roadGraph: philly ? PHILLY_GRAPH : MINI_CITY_GRAPH,
    ...(philly ? { cityPack: PHILLY_CITY_PACK } : {}),
    seed,
    presetId: philly ? initial.activeVehicleId : 'fr_coupe',
    autoCycleTime: philly,
    autoTroubles: philly,
    timeOfDay: 'midday',
    drivingMode: 'Comfort',
    freeVehicleMode: !philly,
    ...(philly ? { startingProgression: initial } : {}),
  });
  let pedal = 0;
  const frames: string[] = [];
  const trips = [];
  const milestones: Record<string, number> = {};
  try {
    const v = city.getVehicleSnapshot();
    for (let n = 0; n < tripsWanted || frames.length * frameMs < minimumSeconds * 1000; n++) {
      const offer = city.spawnCall(
        n === 0 ? { tier: 'standard_vip', autoAccept: false } : { autoAccept: true },
      );
      assert(offer && (n > 0 || city.acceptOffer()));
      const start = frames.length;
      while (city.dispatch.getPhase() !== 'settled') {
        assert(frames.length - start < 12000, 'keyboard trip exceeded ten simulated minutes');
        const command = drive(city);
        // Digital steering returns more slowly than analog. Release the key as
        // the front wheels reach the requested angle.
        const error = command.steer - (0.65 * v.wheels[0].steerAngleRad) / 0.46;
        const steer = Math.abs(error) > 0.075 ? Math.sign(error) : 0;
        const input = makeInput(
          Number(command.throttle > 0.1),
          Number(command.brake > 0.05),
          steer,
        );
        frames.push(
          (input.throttle ? 'W' : input.brake ? 'S' : '') +
            (steer > 0 ? 'A' : steer < 0 ? 'D' : '') +
            (frames.length === start ? 'F' : ''),
        );
        const gas = input.throttle > 0;
        for (let k = 0; k < ticksPerFrame; k++) {
          pedal = gas && !input.brake ? keyThrottle(pedal, v, steer) : 0;
          input.throttle = pedal;
          city.step(input);
          assert.equal(detectSnapshotAnomalies(v).length, 0);
        }
        if (n === 0 && philly) {
          const phase = city.dispatch.getPhase();
          if (phase === 'to_pickup' || phase === 'to_dropoff') {
            const nav = city.navigation.getSnapshot();
            if (nav.hasRoute && nav.distanceRemainingM > 0 && nav.distanceRemainingM <= 45)
              milestones[phase] ??= frames.length;
          } else if (phase === 'pickup_stop' || phase === 'dropoff_stop') {
            const curb = city.dispatch.getSnapshot().curbStop;
            if (curb.elapsedSec > 0.2) milestones[phase + '_' + curb.phase] ??= frames.length;
          }
        }
      }
      const report = city.dispatch.getSnapshot().lastSettlement;
      assert(report && report.callId === offer.callId);
      assert.equal(city.sim.getPoseRevision(), 0);
      assert.equal(
        city.getProgression().completedCalls,
        n + 1 + (philly ? initial.completedCalls : 0),
      );
      trips.push({ frame: frames.length, offer, report, progression: city.getProgression() });
    }
    return { seed, frameMs, frames, trips, milestones, issued: initial };
  } finally {
    city.dispose();
  }
}

declare global {
  interface Window {
    nativeFrame?: typeof requestAnimationFrame;
    replayKeys: (entries: string[], period?: number) => void;
  }
}

// Control only the presentation clock and keyboard. The production game has
// no automation hooks and shares no mutable state with the reference run.
export function installClock(frameMs: number) {
  if (location.protocol === 'http:' || location.protocol === 'https:') {
    const url = new URL(location.href);
    if (!url.searchParams.has('seed')) {
      url.searchParams.set('seed', '20261219');
      history.replaceState(history.state, '', url);
    }
  }
  const queued = new Map<number, FrameRequestCallback>();
  let id = 0,
    time = 100000,
    keys = '';
  window.nativeFrame = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (callback) => {
    queued.set(++id, callback);
    return id;
  };
  window.cancelAnimationFrame = (n) => {
    queued.delete(n);
  };
  window.replayKeys = (entries, period = frameMs) => {
    for (const frame of entries) {
      for (const key of keys)
        if (!frame.includes(key))
          window.dispatchEvent(
            new KeyboardEvent('keyup', {
              code: 'Key' + key,
              key: key.toLowerCase(),
              bubbles: true,
            }),
          );
      for (const key of frame)
        if (!keys.includes(key))
          window.dispatchEvent(
            new KeyboardEvent('keydown', {
              code: 'Key' + key,
              key: key.toLowerCase(),
              bubbles: true,
            }),
          );
      keys = frame;
      // Respect cancellation from a callback earlier in this same frame.
      // A menu transition can dispose the session before its render turn.
      const callbacks = [...queued];
      // A zero period draws a captured 120 Hz state without adding input ticks.
      time += period;
      for (const [token, cb] of callbacks) if (queued.delete(token)) cb(time);
    }
  };
}
