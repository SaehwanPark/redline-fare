import { FixedTimestepLoop } from './core/fixed-loop';
import { SimEventBus } from './shared/events';
import { SeededRng } from './shared/math';
import { createNpcRenderBuffer, type NpcRenderBuffer } from './shared/phase2-types';
import type { RoadGraph } from './shared/road-graph';
import { TrafficManager } from './traffic';

/** The title has its own traffic clock and RNG. Waiting here never consumes
 * an offer, a rider's ETA, or a random number from the driving session. */
export class TitleTraffic {
  private readonly traffic;
  private readonly rng = new SeededRng(215);
  private readonly loop = new FixedTimestepLoop();
  private readonly cars = createNpcRenderBuffer(48);
  private tick = 0;
  seconds = 0;

  constructor(private readonly graph: RoadGraph) {
    this.traffic = new TrafficManager(graph, new SimEventBus(32));
    this.traffic.reset(this.rng, 'evening_rush', graph.spawnPos.x, graph.spawnPos.z);
    this.traffic.writeRenderBuffer(this.cars);
  }

  private readonly advance = (dt: number) => {
    const { spawnPos, spawnYawRad } = this.graph;
    this.tick++;
    this.seconds += dt;
    this.traffic.step(
      dt,
      this.tick,
      this.seconds,
      this.rng,
      spawnPos.x,
      spawnPos.z,
      -Math.sin(spawnYawRad),
      -Math.cos(spawnYawRad),
      0,
      true,
    );
  };

  update(dt: number): Readonly<NpcRenderBuffer> {
    if (dt > 0) {
      this.loop.advance(dt, this.advance);
      this.traffic.writeRenderBuffer(this.cars);
    }
    return this.cars;
  }
}
