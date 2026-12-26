import type { TimedTrip } from './mountain-trip';
import { CircuitReplay } from './circuit-replay';
import { loadBoundBest } from './ghost-store';
import { writeLap } from './circuit-store';
import { PracticeTimer } from './shared/circuit/practice';
import { CleanRun } from './shared/circuit/clean-run';
import { LapClock, type Lap } from './shared/circuit/timing';
import type { Track } from './shared/circuit/track';
import type { VehicleSnapshot } from './shared/types';
import type { DriverSettings } from './shared/driver-settings';
import { mountainKey, mountainSection, type MountainSetup } from './shared/mountain';

export async function mountainRun(
  track: Track,
  setup: MountainSetup,
  settings: DriverSettings,
  trip?: TimedTrip,
) {
  const section = mountainSection(track, setup.drill);
  const key = mountainKey(track, setup.car, settings);
  const prior = setup.drill || trip ? null : await loadBoundBest(key, track.length);
  const replay = prior
    ? new CircuitReplay(key, 'personal', prior.lap?.time, undefined, prior.ghost)
    : null;
  const drill = () => (setup.drill ? new PracticeTimer(track, section) : null);
  let timer = drill(),
    unsaved = false;
  const start = timer?.start ?? 10;
  function save(lap: Lap) {
    unsaved = !writeLap(key, track.length, lap);
  }
  const clean = setup.drill ? undefined : new CleanRun();
  const fresh = () => new LapClock(track, start, replay ? save : undefined, clean);
  let clock = fresh();
  clock.best = prior?.lap ?? null;
  return {
    trip,
    section,
    start,
    replay,
    get clock() {
      return clock;
    },
    get timer() {
      return timer;
    },
    get done() {
      if (trip) return trip.stage === 'turn' || trip.stage === 'complete';
      return timer?.done ?? clock.finished;
    },
    get time() {
      return timer?.elapsed ?? (clock.finished ? clock.last : clock.elapsed);
    },
    get unsaved() {
      if (trip) return trip.unsaved;
      return !!replay && (replay.unsaved || (unsaved && !replay.backedUp));
    },
    restart() {
      clean?.stop('reset');
      const best = clock.best;
      clock = fresh();
      clock.best = best;
      timer = drill();
      replay?.reset();
    },
    tick(v: Readonly<VehicleSnapshot>) {
      clock.tick(v);
      if (trip && clock.finished) {
        if (trip.stage === 'down' || trip.stage === 'up')
          trip.finish(setup.uphill, clock.last, clock.valid === 1);
        trip.stop(v.speedMs, v.groundedWheels);
      } else if (timer) timer.advance(v.tick, clock.loc.s, v.speedKmh, clock.fault);
      else replay?.tick(v, clock);
    },
  };
}
