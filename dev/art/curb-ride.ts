import type { Page } from 'playwright';
import type {} from './zip-curbs';

// Use the packaged keyboard path. No pose edits after accepting the first
// offer. Track cars that were already passing through the stopping area.
function steps({ start, id }: { start: number; id: string }) {
  const { city, pose } = window.curbTest;
  const renderer = window.zipRenderer!;
  const mesh = renderer['built'].scene.getObjectByName('Waiting passenger');
  const a = city.roadGraph.anchorById.get(id)!;
  const buffer = city.npcRenderBuffer;
  const frames = [];
  for (let j = 0; j < 20; j++) {
    const frame = start + j;
    const key = frame < 96 ? 'W' : '';
    if (frame >= 0) window.replayKeys([key]);
    const phase = city.dispatch.getPhase();
    const v = city.getVehicleSnapshot();
    const cars = [];
    for (let i = 0; i < buffer.count; i++) {
      const x = buffer.posX[i]! - a.pos.x,
        z = buffer.posZ[i]! - a.pos.z;
      const along = x * a.dirX + z * a.dirZ,
        across = x * a.rightX + z * a.rightZ;
      if (Math.abs(across) <= 2.4 && Math.abs(along) < 12)
        cars.push({ id: buffer.id[i]!, along, across, speed: buffer.speedMs[i]! });
    }
    frames.push({
      tick: v.tick,
      phase,
      speed: v.speedKmh,
      rpm: v.engineRpm,
      idle: city.sim.getPreset().drivetrain.idleRpm,
      brakes: v.brakingLightsOn,
      hazards: v.hazardLightsOn,
      active: v.autoStopActive,
      spin: v.wheels.map((w) => w.spinAngleRad * city.sim.getPreset().wheelRadiusM),
      cue: v.tireCue,
      hud: Number(document.querySelector('.hud-speed')?.textContent),
      x: v.position.x,
      z: v.position.z,
      distance: Math.hypot(v.position.x - a.pos.x, v.position.z - a.pos.z),
      pose: city.sim.getPoseRevision() - pose,
      hits: v.totalCollisions,
      visible: !!mesh?.visible,
      calls: renderer.stats.drawCalls,
      cars,
    });
    if (phase === 'to_dropoff') break;
  }
  return frames;
}

export async function boardAtCurb(page: Page, id: string) {
  // This is an accelerated input replay, never a performance measurement.
  // Advance the DOM's 33 ms throttle at the same rate as the RAF tape.
  // Otherwise the HUD can lag 20 virtual frames in one page.evaluate call.
  await page.evaluate(() => {
    const play = window.replayKeys;
    let now = performance.now();
    performance.now = () => now;
    window.replayKeys = (entries) => {
      for (const input of entries) {
        now += 1000 / 60;
        play([input]);
      }
    };
  });
  const frames = [];
  for (let start = -1; start < 600; start += 20) {
    const data = await page.evaluate(steps, { start, id });
    frames.push(...data);
    if (data.at(-1)?.phase === 'to_dropoff') break;
  }
  return frames;
}
