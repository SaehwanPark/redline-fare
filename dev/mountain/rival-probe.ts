import type { Battle } from '../../src/core/competition/battle';
import { CircuitDriver } from '../../src/core/competition/driver';
import type { SessionHooks } from '../../src/center-session';

export function observe(game: Battle, hooks: SessionHooks) {
  const { field, judge, progress } = game;
  const { step, sim, renderer } = hooks;
  hooks.step = () => {};
  const car = field.cars[0]!;
  const bot = new CircuitDriver(field.track, 41001, 1, undefined, car.spec);
  bot.reset(judge.leader === 1);
  window.driveLeg = () => {
    const revision = sim.getPoseRevision();
    bot.input.throttle = 1;
    for (let i = 0; i < 150000 && !hooks.blocked(); i++) {
      step(judge.started && progress[0]!.finish < 0 ? bot.drive(field.cars, 0) : bot.input);
      if (
        sim.getPoseRevision() !== revision ||
        !field.cars.every((c) => Number.isFinite(c.state.speedMs))
      )
        throw Error('Invalid state at tick ' + i);
    }
    hooks.draw(false);
    renderer.resetVisuals(car.state);
    return {
      rule: judge.setup.rule,
      round: judge.round,
      direction: field.track.direction,
      leader: judge.leader,
      cars: field.cars.map((c) => c.spec.mountain?.id ?? c.spec.id),
      decision: judge.decision,
      winner: judge.winner,
      ticks: game.ticks,
      ends: progress.map((p) => p.finish),
    };
  };
  return hooks;
}
declare global {
  interface Window {
    driveLeg: () => {
      rule: string;
      round: number;
      direction: string;
      leader: number;
      cars: string[];
      decision: string;
      winner: number;
      ticks: number;
      ends: number[];
    };
  }
}
