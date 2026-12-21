import { DriveSound } from '../../src/audio/drive-sound';
import type { VehicleSnapshot } from '../../src/shared/types';

// Isolate the actual road bus from the drivetrain and compare stereo energy.
export async function soundCheck(snapshot: Readonly<VehicleSnapshot>) {
  const conditions = ['asphalt', 'concrete', 'grass', 'kerb', 'kerb'] as const;
  const samples = [];
  const sampleRate = 24000;
  for (const [i, surface] of conditions.entries()) {
    const ctx = new OfflineAudioContext(2, sampleRate, sampleRate);
    const sound = new DriveSound(ctx, ctx.createGain(), ctx.destination);
    const v = structuredClone(snapshot) as VehicleSnapshot;
    v.dominantSurface = surface;
    v.speedMs = 25;
    v.tireCue = 'quiet';
    v.groundedWheels = 4;
    for (let k = 0; k < 4; k++) {
      const w = v.wheels[k]!;
      w.grounded = true;
      w.surface = surface === 'kerb' && k % 2 !== i % 2 ? 'asphalt' : surface;
    }
    for (let j = 0; j < 60; j++) {
      v.simTimeSec = j / 60;
      sound.update(v, j / 60);
    }
    const buffer = await ctx.startRendering();
    function channel(i: number) {
      const data = buffer.getChannelData(i);
      let energy = 0;
      for (let j = 6000; j < data.length; j++) energy += data[j]! ** 2;
      return Math.sqrt(energy / (data.length - 6000));
    }
    samples.push({ surface, left: channel(0), right: channel(1) });
  }
  return samples;
}
