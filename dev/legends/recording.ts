import { HeadlessSimulation } from '../../src/core/simulation';
import { DriveSound, DRIVE_VOICES } from '../../src/audio/drive-sound';
import type { VehiclePreset } from '../../src/shared/presets';
import { circuitLayout } from '../../src/shared/circuit/track';
import { straight } from './straight';
import { makeInput } from '../headless/scenarios';

// Schedule from two physical ticks per sound update on a flat approach. The
// second render suspends mid-pull, then resumes the same buffers and ramps.
export async function recording(spec: VehiclePreset) {
  const rate = 24000,
    seconds = 21;
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(straight(), 10),
    presetId: spec.id,
    drivingMode: 'Sport',
    seed: 731,
  });
  try {
    sim.loadPreset(spec, true);
    const v = sim.getSnapshot(),
      u = makeInput(0, 0, 0, 0, false);
    const make = () => {
      const ctx = new OfflineAudioContext(2, seconds * rate, rate);
      let voices = 0;
      const create = ctx.createBufferSource.bind(ctx);
      ctx.createBufferSource = () => {
        voices++;
        return create();
      };
      const gain = ctx.createGain();
      gain.gain.value = 0.78;
      gain.connect(ctx.destination);
      return {
        ctx,
        sound: new DriveSound(ctx, gain, gain, spec.track?.model),
        voices: () => voices,
      };
    };
    const a = make(),
      b = make();
    const cues: number[][] = [];
    let stopped = false;
    for (let k = 0; k < seconds * 60; k++) {
      const t = k / 60;
      u.throttle = Number(t >= 1 && t < 10);
      if (t >= 11 && v.speedMs < 0.25) stopped = true;
      u.brake = t >= 11 && !stopped ? 0.96 : 0;
      u.handbrake = Number(stopped);
      sim.step(u);
      sim.step(u);
      a.sound.update(v, t);
      b.sound.update(v, t);
      cues.push([
        v.tick,
        v.speedKmh,
        v.gear,
        v.engineRpm,
        v.engineLoad,
        u.throttle,
        u.brake,
        v.track!.boost,
        v.track!.axleFrontNm,
        v.track!.axleRearNm,
        v.track!.electric?.motorRpm ?? 0,
        v.track!.electric?.motorKW ?? 0,
        v.track!.electric?.regenKW ?? 0,
        v.track!.electric?.opening ?? 0,
        v.track!.electric?.energyKWh ?? 0,
        v.track!.hybrid?.engineKW ?? 0,
        v.track!.hybrid?.frontKW ?? 0,
        v.track!.hybrid?.crankKW ?? 0,
        v.track!.hybrid?.compressorKW ?? 0,
        v.track!.hybrid?.generatorKW ?? 0,
        v.track!.hybrid?.ventRad ?? 0,
      ]);
    }
    if (!stopped || v.speedKmh > 1 || v.totalCollisions) throw Error('failed stop ' + v.speedKmh);
    const paused = b.ctx.suspend(5);
    const rendered = b.ctx.startRendering();
    await paused;
    await b.ctx.resume();
    const resumed = await rendered,
      uninterrupted = await a.ctx.startRendering();
    let max = 0,
      maxError = 0;
    const data = new Float32Array(rate * seconds * 2);
    for (let ch = 0; ch < 2; ch++) {
      const x = uninterrupted.getChannelData(ch),
        y = resumed.getChannelData(ch);
      for (let i = 0; i < x.length; i++) {
        max = Math.max(max, Math.abs(x[i]!));
        maxError = Math.max(maxError, Math.abs(x[i]! - y[i]!));
        data[i * 2 + ch] = x[i]!;
      }
    }
    const levels = cues.map((_, k) => {
      let sum = 0;
      for (let i = 0; i < 800; i++) sum += data[k * 800 + i]! ** 2;
      return Math.sqrt(sum / 800);
    });
    const voices = [a.voices(), b.voices()];
    const missing = levels.filter((r, k) => r < 1e-5 && cues[k]![1]! > 10).length;
    if (!(
      max > 0 &&
      max < 1 &&
      maxError < 1e-6 &&
      !missing &&
      voices.every((n) => n === DRIVE_VOICES)
    ))
      throw Error(JSON.stringify({ max, maxError, voices, missing }));
    const bytes = new Uint8Array(data.buffer);
    let text = '';
    for (let i = 0; i < bytes.length; i += 16384)
      text += String.fromCharCode(...bytes.subarray(i, i + 16384));
    return { rate, seconds, pcm: btoa(text), max, maxError, voices, missing, cues, levels };
  } finally {
    sim.dispose();
  }
}
