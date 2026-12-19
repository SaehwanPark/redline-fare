import { FloatRingBuffer } from '../shared/ring-buffer';
import type { RenderPerfStats } from '../shared/types';

interface PerfMemoryInfo {
  usedJSHeapSize: number;
}

interface PerformanceWithMemory extends Performance {
  memory?: PerfMemoryInfo;
}

/** Zero-allocation frame timing, FPS, draw-call, and heap monitor. */
export class PerfStatsTracker {
  private readonly frameTimes = new FloatRingBuffer(60);
  private readonly physicsTimes = new FloatRingBuffer(60);
  readonly stats: RenderPerfStats = {
    fps: 60,
    frameMs: 16.6,
    physicsMs: 0,
    drawCalls: 0,
    triangles: 0,
    drsScale: 1.0,
    backendName: 'init',
    jsHeapMb: null,
  };

  record(
    frameMs: number,
    physicsMs: number,
    drawCalls: number,
    triangles: number,
    drsScale: number,
    backendName: string,
  ): Readonly<RenderPerfStats> {
    if (frameMs >= 1.0 && frameMs <= 500) {
      this.frameTimes.push(frameMs);
    }
    this.physicsTimes.push(physicsMs);
    const avgFrame = Math.max(this.frameTimes.average(), 1.0);
    this.stats.fps = this.frameTimes.count() > 0 ? Math.min(240, Math.round(1000 / avgFrame)) : 60;
    this.stats.frameMs = this.frameTimes.count() > 0 ? avgFrame : 16.6;
    this.stats.physicsMs = this.physicsTimes.average();
    this.stats.drawCalls = drawCalls;
    this.stats.triangles = triangles;
    this.stats.drsScale = drsScale;
    this.stats.backendName = backendName;

    const perfWithMem = performance as PerformanceWithMemory;
    if (perfWithMem.memory && typeof perfWithMem.memory.usedJSHeapSize === 'number') {
      this.stats.jsHeapMb = perfWithMem.memory.usedJSHeapSize / (1024 * 1024);
    } else {
      this.stats.jsHeapMb = null;
    }

    return this.stats;
  }
}
