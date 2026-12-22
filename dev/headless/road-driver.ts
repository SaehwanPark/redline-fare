import type { RoadExam } from '../../src/core/road-exam';
import { driveInTraffic } from './route-driver';
import { keyThrottle } from '../../src/input/key-throttle';
import { makeInput } from './scenarios';
import { rollingError } from './rolling-check';
import { evaluateSignalAspect } from '../../src/shared/road-graph';

export function roadCommand(exam: RoadExam, digital = true) {
  const city = exam.city,
    v = city.getVehicleSnapshot();
  const u = driveInTraffic(city);
  const error = u.steer - (0.65 * v.wheels[0].steerAngleRad) / 0.46;
  const edge = city.roadGraph.edges[city.navigation.getCurrentEdgeIndex()]!;
  const end = city.roadGraph.nodes[edge.toNodeIndex]!;
  const left = (end.x - v.position.x) * edge.dirX + (end.z - v.position.z) * edge.dirZ;
  const stop =
    left > 7 &&
    left < 20 &&
    evaluateSignalAspect(end, edge, v.simTimeSec) !== 'green' &&
    !city.dispatch.isAutoStopping();
  const gas = !stop && u.throttle > 0.1 && v.speedKmh < 28;
  // Pace the brake key for a 4 m/s² approach. A continuous press from
  // the first yellow light can lock in a harsh stop even at 28 km/h.
  const stoppingSpeed = Math.max(4, 3.6 * Math.sqrt(8 * Math.max(0, left - 9)));
  const brake = stop ? v.speedKmh > stoppingSpeed : u.brake > 0.05 || v.speedKmh > 31;
  const turn = digital ? (Math.abs(error) > 0.075 ? Math.sign(error) : 0) : u.steer;
  return { gas, brake, turn, stop };
}

export function driveRoad(exam: RoadExam, until = Infinity) {
  const v = exam.city.getVehicleSnapshot();
  const elasticLimit = exam.city.sim.getPreset().tire.slipRatioPlateauStart;
  let pedal = 0,
    waiting = 0;
  const frames: string[] = [];
  for (let i = 0; i < 6000 && !exam.passed && !exam.fault && exam.count < until; i++) {
    const { gas, brake, turn, stop } = roadCommand(exam);
    if (stop) waiting++;
    const frame = makeInput(0, Number(brake), turn);
    frames.push((brake ? 'S' : gas ? 'W' : '') + (turn > 0 ? 'A' : turn < 0 ? 'D' : ''));
    for (let k = 0; k < 6; k++) {
      pedal = gas && !brake ? keyThrottle(pedal, v, turn) : 0;
      frame.throttle = pedal;
      exam.step(frame);
      const issue = rollingError(v, elasticLimit);
      if (issue) throw Error('road tick ' + v.tick + ' ' + issue);
    }
  }
  return { frames, waiting };
}

// Release the keys for one frame, then steer left into the curb after the second checkpoint.
export function collisionFrames(exam: RoadExam) {
  const { frames } = driveRoad(exam, 2);
  frames.push('');
  for (let k = 0; k < 6; k++) exam.step(makeInput());
  let pedal = 0;
  for (let i = 0; i < 150 && !exam.fault; i++) {
    frames.push('WA');
    for (let k = 0; k < 6; k++) {
      pedal = keyThrottle(pedal, exam.city.getVehicleSnapshot(), 1);
      exam.step(makeInput(pedal, 0, 1));
    }
  }
  return frames;
}
